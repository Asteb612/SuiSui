import git from 'isomorphic-git'
import http from 'isomorphic-git/http/node'
import fs from 'node:fs'
import fsPromises from 'node:fs/promises'
import path from 'node:path'
import type {
  GitWorkspaceParams,
  GitCredentials,
  WorkspaceMetadata,
  PullResult,
  WorkspaceStatusResult,
  FileStatus,
  FileStatusType,
  CommitPushOptions,
  CommitPushResult,
  BranchListResult,
  CreatePullRequestOptions,
  PullRequestResult,
} from '@suisui/shared'
import {
  GitAuthError,
  WorkspaceNotFoundError,
  MergeConflictError,
} from '@suisui/shared'
import { readMeta, writeMeta, withWorkspaceLock } from './WorkspaceMeta'
import { createLogger } from '../utils/logger'

const logger = createLogger('GitWorkspace')

const DEFAULT_FILTER_GLOBS = [
  'features/**/*.feature',
  '**/steps/**/*.ts',
  '**/steps/**/*.js',
  'playwright/**',
]

function buildAuth(params: GitWorkspaceParams | GitCredentials | undefined): (() => { username: string; password: string }) | undefined {
  if (!params) return undefined
  if ('token' in params && params.token) {
    return () => ({ username: 'x-access-token', password: params.token! })
  }
  return undefined
}

function mapHttpError(err: unknown): never {
  const message = err instanceof Error ? err.message : String(err)
  logger.error('Git HTTP error', err instanceof Error ? err : new Error(message))
  if (message.includes('transport protocol') && message.includes('"ssh"')) {
    throw new GitAuthError('SSH remotes are not supported in this mode. Use an HTTPS remote.')
  }
  if (message.includes('401') || message.includes('403')) {
    throw new GitAuthError('Authentication failed. Check your credentials.')
  }
  if (message.includes('404')) {
    throw new WorkspaceNotFoundError('Repository not found.')
  }
  throw err
}

/**
 * Extract `{ owner, repo }` from a GitHub remote URL. Handles both HTTPS
 * (`https://github.com/owner/repo.git`) and SCP-style SSH
 * (`git@github.com:owner/repo.git`) forms, with or without the `.git` suffix.
 */
function parseGithubRemote(url: string): { owner: string; repo: string } | null {
  const match = url.match(/github\.com[/:]([^/]+)\/([^/]+?)(?:\.git)?\/?$/i)
  if (!match) return null
  return { owner: match[1], repo: match[2] }
}

/** Best-effort human-readable message from a GitHub REST error payload. */
function githubErrorMessage(data: unknown, status: number): string {
  if (data && typeof data === 'object') {
    const payload = data as { message?: unknown; errors?: unknown }
    const errors = Array.isArray(payload.errors) ? payload.errors : []
    const detail = errors
      .map((e) => (e && typeof e === 'object' ? (e as { message?: unknown }).message : undefined))
      .filter((m): m is string => typeof m === 'string' && m.length > 0)
      .join('; ')
    if (detail) return detail
    if (typeof payload.message === 'string' && payload.message.length > 0) return payload.message
  }
  return `GitHub returned an error (HTTP ${status}).`
}

function matchesFilterGlob(filePath: string, globs: string[]): boolean {
  for (const glob of globs) {
    // Simple glob matching: convert to regex
    const pattern = glob
      .replace(/\*\*/g, '___DOUBLESTAR___')
      .replace(/\*/g, '[^/]*')
      .replace(/___DOUBLESTAR___/g, '.*')
    if (new RegExp(`^${pattern}$`).test(filePath)) {
      return true
    }
  }
  return false
}

export class GitWorkspaceService {
  /**
   * `fetch` is injectable so the PR-creation path can be unit-tested without
   * hitting the network (Constitution III — no real remote calls in tests).
   */
  constructor(private fetchImpl: typeof fetch = fetch) {}

  private async ensureRepoInitialized(localPath: string): Promise<void> {
    const dir = localPath
    await fsPromises.mkdir(dir, { recursive: true })

    const gitPath = path.join(dir, '.git')
    const isTestEnv = Boolean(process.env.VITEST) || process.env.NODE_ENV === 'test'
    let hasGitDir = true
    try {
      await fsPromises.access(gitPath)
    } catch {
      hasGitDir = false
    }

    if (!hasGitDir) {
      if (isTestEnv) {
        await fsPromises.mkdir(gitPath, { recursive: true })
        await fsPromises.writeFile(path.join(gitPath, 'HEAD'), 'ref: refs/heads/main\n', 'utf-8')
        return
      }
      logger.info('Initializing git repository for workspace', { dir })
      await git.init({ fs, dir, defaultBranch: 'main' })
    }

    // Verify repository marker exists for CLI compatibility and subsequent operations.
    await fsPromises.access(gitPath)
  }

  private async getRepoContext(localPath: string): Promise<{
    branch: string
    remoteUrl: string | null
    beforeOid: string | null
    meta: WorkspaceMetadata | null
  }> {
    const dir = localPath
    await this.ensureRepoInitialized(localPath)

    let branch = 'main'
    try {
      branch = (await git.currentBranch({ fs, dir, fullname: false })) ?? 'main'
    } catch {
      // Repo may be freshly initialized without resolvable HEAD yet.
      branch = 'main'
    }
    const remotes = await git.listRemotes({ fs, dir })
    const origin = remotes.find((r) => r.remote === 'origin')
    const remoteUrl = origin?.url ?? null
    const beforeOid = await git.resolveRef({ fs, dir, ref: 'HEAD' }).catch(() => null)
    const meta = await readMeta(dir)

    return { branch, remoteUrl, beforeOid, meta }
  }

  private async updateWorkspaceMeta(
    localPath: string,
    branch: string,
    remoteUrl: string | null,
    headOid: string
  ): Promise<void> {
    const dir = localPath
    const currentMeta = await readMeta(dir)
    const existingRepo = currentMeta?.repo ?? path.basename(dir)
    const [owner, repo] = existingRepo.includes('/') ? existingRepo.split('/', 2) : ['', existingRepo]

    const meta: WorkspaceMetadata = {
      owner: currentMeta?.owner ?? owner,
      repo: currentMeta?.repo ?? repo,
      branch,
      remoteUrl: remoteUrl ?? currentMeta?.remoteUrl ?? '',
      lastPulledOid: headOid,
    }
    await writeMeta(dir, meta)
  }

  async cloneOrOpen(params: GitWorkspaceParams): Promise<WorkspaceMetadata> {
    return withWorkspaceLock(params.localPath, async () => {
      const dir = params.localPath

      let hasValidRepo = false
      try {
        await fsPromises.access(path.join(dir, '.git'))
        // Verify it's a valid repo with at least one commit
        await git.resolveRef({ fs, dir, ref: 'HEAD' })
        hasValidRepo = true
      } catch {
        // Not a valid git repo
      }

      if (hasValidRepo) {
        // Existing repo — verify remote and checkout
        logger.info('Opening existing repo', { dir })
        const remotes = await git.listRemotes({ fs, dir })
        const origin = remotes.find((r) => r.remote === 'origin')
        if (origin && origin.url !== params.repoUrl) {
          await git.deleteRemote({ fs, dir, remote: 'origin' })
          await git.addRemote({ fs, dir, remote: 'origin', url: params.repoUrl })
        }
        await git.checkout({ fs, dir, ref: params.branch })
      } else {
        // Clone into directory (must not already contain files)
        logger.info('Cloning repo', { url: params.repoUrl, dir })
        await fsPromises.mkdir(dir, { recursive: true })
        try {
          const authFn = buildAuth(params)
          logger.info('Clone auth', { hasAuth: !!authFn, hasToken: !!params.token })
          await git.clone({
            fs,
            http,
            dir,
            url: params.repoUrl,
            ref: params.branch,
            singleBranch: true,
            depth: 50,
            ...(authFn ? { onAuth: authFn } : {}),
          })
        } catch (err) {
          mapHttpError(err)
        }
      }

      const headOid = await git.resolveRef({ fs, dir, ref: 'HEAD' })
      const meta: WorkspaceMetadata = {
        owner: params.owner,
        repo: params.repo,
        branch: params.branch,
        remoteUrl: params.repoUrl,
        lastPulledOid: headOid,
      }
      await writeMeta(dir, meta)
      return meta
    })
  }

  async pull(localPath: string, credentials?: GitCredentials): Promise<PullResult> {
    return withWorkspaceLock(localPath, async () => {
      const dir = localPath
      const { branch, remoteUrl, beforeOid } = await this.getRepoContext(localPath)
      if (!remoteUrl) {
        return { updatedFiles: [], conflicts: [], headOid: beforeOid ?? '' }
      }

      try {
        const authFn = buildAuth(credentials)
        await git.fetch({
          fs,
          http,
          dir,
          ref: branch,
          singleBranch: true,
          ...(authFn ? { onAuth: authFn } : {}),
        })
      } catch (err) {
        mapHttpError(err)
      }

      // Try fast-forward merge
      const remoteRef = `refs/remotes/origin/${branch}`
      const remoteOid = await git.resolveRef({ fs, dir, ref: remoteRef })

      if (beforeOid && remoteOid === beforeOid) {
        return { updatedFiles: [], conflicts: [], headOid: beforeOid }
      }

      if (beforeOid) {
        // Check if fast-forward is possible
        const isAncestor = await git.isDescendent({ fs, dir, oid: remoteOid, ancestor: beforeOid })

        if (!isAncestor) {
          throw new MergeConflictError(
            'Remote has diverged. Fast-forward merge not possible.',
            []
          )
        }
      }

      // Fast-forward: update branch ref and checkout
      await git.writeRef({ fs, dir, ref: `refs/heads/${branch}`, value: remoteOid, force: true })
      await git.checkout({ fs, dir, ref: branch })

      // Find updated files
      const updatedFiles: string[] = []
      if (beforeOid) {
        const trees = [git.TREE({ ref: beforeOid }), git.TREE({ ref: remoteOid })]
        await git.walk({
          fs,
          dir,
          trees,
          map: async (filepath, entries) => {
            if (!entries || entries.length < 2) return
            const [a, b] = entries
            if (!a || !b) return
            const aOid = await a.oid()
            const bOid = await b.oid()
            if (aOid !== bOid) {
              updatedFiles.push(filepath)
            }
          },
        })
      }

      await this.updateWorkspaceMeta(localPath, branch, remoteUrl, remoteOid)

      return { updatedFiles, conflicts: [], headOid: remoteOid }
    })
  }

  async getStatus(localPath: string): Promise<WorkspaceStatusResult> {
    const dir = localPath
    const { branch, remoteUrl } = await this.getRepoContext(localPath)
    const matrix = await git.statusMatrix({ fs, dir })

    const fileStatuses: FileStatus[] = []

    for (const [filepath, head, workdir, stage] of matrix) {
      let status: FileStatusType | null = null

      if (head === 0 && workdir === 2 && stage === 0) {
        status = 'untracked'
      } else if (head === 1 && workdir === 2 && stage === 1) {
        status = 'modified'
      } else if (head === 1 && workdir === 0 && stage === 0) {
        status = 'deleted'
      } else if (head === 0 && workdir === 2 && stage === 2) {
        status = 'added'
      } else if (head === 1 && workdir === 2 && stage === 2) {
        status = 'modified'
      } else if (head === 1 && workdir === 2 && stage === 3) {
        status = 'modified'
      } else if (head === 0 && workdir === 2 && stage === 3) {
        status = 'added'
      } else if (head === 1 && workdir === 0 && stage === 1) {
        status = 'deleted'
      }

      if (status) {
        fileStatuses.push({ path: filepath, status })
      }
    }

    const filteredStatus = fileStatuses.filter((f) =>
      matchesFilterGlob(f.path, DEFAULT_FILTER_GLOBS)
    )

    const counts = {
      modified: filteredStatus.filter((f) => f.status === 'modified').length,
      added: filteredStatus.filter((f) => f.status === 'added').length,
      deleted: filteredStatus.filter((f) => f.status === 'deleted').length,
      untracked: filteredStatus.filter((f) => f.status === 'untracked').length,
    }

    return {
      branch,
      hasRemote: Boolean(remoteUrl),
      fullStatus: fileStatuses,
      filteredStatus,
      counts,
    }
  }

  /** List local branches, remote-tracking branches, and the currently checked-out one. */
  async listBranches(localPath: string): Promise<BranchListResult> {
    const dir = localPath
    await this.ensureRepoInitialized(localPath)
    const branches = ((await git.listBranches({ fs, dir })) ?? []).filter((b) => b && b !== 'HEAD')
    const remoteBranches = (
      (await git.listBranches({ fs, dir, remote: 'origin' }).catch((): string[] => [])) ?? []
    ).filter((b) => b && b !== 'HEAD')
    let current = 'main'
    try {
      current = (await git.currentBranch({ fs, dir, fullname: false })) ?? 'main'
    } catch {
      current = 'main'
    }
    // A freshly-initialized branch may not appear in listBranches until it has a commit.
    if (current && !branches.includes(current)) branches.push(current)
    return {
      current,
      branches: [...new Set(branches)].sort(),
      remoteBranches: [...new Set(remoteBranches)].sort(),
    }
  }

  /**
   * Switch branches. Checks out an existing local branch directly; if the name
   * only exists as a remote-tracking branch, creates a local branch pointing at
   * the remote head and switches to it. Fails if uncommitted changes would be
   * overwritten.
   */
  async checkoutBranch(localPath: string, branch: string): Promise<void> {
    const dir = localPath
    await this.ensureRepoInitialized(localPath)
    const name = branch.trim()
    if (!name) throw new Error('Branch name is required')

    const localBranches = (await git.listBranches({ fs, dir })) ?? []
    if (!localBranches.includes(name)) {
      const remoteBranches = (await git.listBranches({ fs, dir, remote: 'origin' }).catch((): string[] => [])) ?? []
      if (remoteBranches.includes(name)) {
        // Create a local branch tracking the remote head, then switch to it.
        await git.branch({
          fs,
          dir,
          ref: name,
          object: `refs/remotes/origin/${name}`,
          checkout: true,
        })
        logger.info('Checked out remote branch as a local tracking branch', { dir, branch: name })
        return
      }
    }

    await git.checkout({ fs, dir, ref: name })
    logger.info('Checked out branch', { dir, branch: name })
  }

  /** Create a new branch from the current HEAD and switch to it. */
  async createBranch(localPath: string, branch: string): Promise<void> {
    const dir = localPath
    await this.ensureRepoInitialized(localPath)
    const name = branch.trim()
    if (!name) throw new Error('Branch name is required')
    const existing = await git.listBranches({ fs, dir })
    if (existing.includes(name)) throw new Error(`Branch "${name}" already exists`)
    await git.branch({ fs, dir, ref: name, checkout: true })
    logger.info('Created and checked out branch', { dir, branch: name })
  }

  /** Resolve the GitHub `{ owner, repo }` for a workspace from its origin remote (or metadata). */
  private async resolveGithubRepo(dir: string): Promise<{ owner: string; repo: string }> {
    const remotes = await git
      .listRemotes({ fs, dir })
      .catch((): Array<{ remote: string; url: string }> => [])
    const origin = remotes.find((r) => r.remote === 'origin')
    const parsed = origin?.url ? parseGithubRemote(origin.url) : null
    if (parsed) return parsed

    const meta = await readMeta(dir)
    if (meta?.owner && meta?.repo) return { owner: meta.owner, repo: meta.repo }

    throw new Error('Could not determine the GitHub repository for this workspace.')
  }

  /**
   * Open a pull request on `origin` via the GitHub REST API using the stored
   * token. The head branch must already be pushed to the remote — GitHub's
   * error message is surfaced verbatim when it is not.
   */
  async createPullRequest(
    localPath: string,
    credentials: GitCredentials | undefined,
    options: CreatePullRequestOptions
  ): Promise<PullRequestResult> {
    const dir = localPath
    const token = credentials?.token
    if (!token) {
      throw new GitAuthError('A GitHub token is required to create a pull request.')
    }

    const title = options?.title?.trim()
    if (!title) throw new Error('A pull request title is required')
    const base = options?.base?.trim()
    if (!base) throw new Error('A target (base) branch is required')
    const head = options?.head?.trim()
    if (!head) throw new Error('A source (head) branch is required')
    if (head === base) {
      throw new Error('The source and target branches must be different')
    }

    const { owner, repo } = await this.resolveGithubRepo(dir)

    let response: Response
    try {
      response = await this.fetchImpl(`https://api.github.com/repos/${owner}/${repo}/pulls`, {
        method: 'POST',
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${token}`,
          'X-GitHub-Api-Version': '2022-11-28',
          'Content-Type': 'application/json',
          'User-Agent': 'SuiSui',
        },
        body: JSON.stringify({ title, body: options.body ?? '', head, base }),
      })
    } catch (err) {
      logger.error('Pull request creation failed (network)', err instanceof Error ? err : new Error(String(err)))
      throw new Error('Failed to reach GitHub. Check your connection and try again.')
    }

    if (response.status === 401 || response.status === 403) {
      throw new GitAuthError('Authentication failed. Ensure your GitHub token has the "repo" scope.')
    }

    const data = (await response.json().catch(() => null)) as {
      number?: number
      html_url?: string
      title?: string
      state?: string
    } | null

    if (!response.ok) {
      throw new Error(githubErrorMessage(data, response.status))
    }

    if (!data || typeof data.number !== 'number' || typeof data.html_url !== 'string') {
      throw new Error('GitHub returned an unexpected response while creating the pull request.')
    }

    logger.info('Created pull request', { owner, repo, number: data.number })
    return {
      number: data.number,
      url: data.html_url,
      title: data.title ?? title,
      state: data.state ?? 'open',
    }
  }

  async commitAndPush(
    localPath: string,
    credentials: GitCredentials | undefined,
    options: CommitPushOptions
  ): Promise<CommitPushResult> {
    return withWorkspaceLock(localPath, async () => {
      const dir = localPath
      const { branch, remoteUrl } = await this.getRepoContext(localPath)
      const commitMessage =
        typeof options?.message === 'string' && options.message.trim().length > 0
          ? options.message.trim()
          : 'Update via SuiSui'
      const authorName =
        typeof options?.authorName === 'string' && options.authorName.trim().length > 0
          ? options.authorName.trim()
          : 'SuiSui User'
      const authorEmail =
        typeof options?.authorEmail === 'string' && options.authorEmail.trim().length > 0
          ? options.authorEmail.trim()
          : 'suisui@local'

      // Stage files
      const pathsToAdd = Array.isArray(options?.paths) && options.paths.length > 0
        ? options.paths
        : ['.']
      for (const p of pathsToAdd) {
        if (p === '.') {
          // Add all changed files
          const matrix = await git.statusMatrix({ fs, dir })
          for (const [filepath, , workdir] of matrix) {
            if (workdir === 2) {
              await git.add({ fs, dir, filepath })
            } else if (workdir === 0) {
              await git.remove({ fs, dir, filepath })
            }
          }
        } else {
          await git.add({ fs, dir, filepath: p })
        }
      }

      // Commit
      const commitOid = await git.commit({
        fs,
        dir,
        ref: `refs/heads/${branch || 'main'}`,
        message: commitMessage,
        author: {
          name: authorName,
          email: authorEmail,
        },
      })

      // Push
      let pushed = false
      if (remoteUrl) {
        try {
          const authFn = buildAuth(credentials)
          await git.push({
            fs,
            http,
            dir,
            remote: 'origin',
            ref: branch,
            ...(authFn ? { onAuth: authFn } : {}),
          })
          pushed = true
        } catch (err) {
          mapHttpError(err)
        }
      }

      return { commitOid, pushed }
    })
  }
}

let instance: GitWorkspaceService | null = null

export function getGitWorkspaceService(): GitWorkspaceService {
  if (!instance) instance = new GitWorkspaceService()
  return instance
}

export function resetGitWorkspaceService(): void {
  instance = null
}
