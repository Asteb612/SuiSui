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
  WorkspaceDiffResult,
  FileChangeType,
} from '@suisui/shared'
import {
  GitAuthError,
  WorkspaceNotFoundError,
  MergeConflictError,
  buildFileDiff,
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
 * Classify one `git.statusMatrix` row (`[filepath, head, workdir, stage]`) into a
 * user-facing status. Shared by `getStatus` and `getDiff` so both agree on what
 * "changed" means. Returns null for rows that represent no change.
 */
function classifyStatusRow(head: number, workdir: number, stage: number): FileStatusType | null {
  if (head === 0 && workdir === 2 && stage === 0) return 'untracked'
  if (head === 1 && workdir === 2 && stage === 1) return 'modified'
  if (head === 1 && workdir === 0 && stage === 0) return 'deleted'
  if (head === 0 && workdir === 2 && stage === 2) return 'added'
  if (head === 1 && workdir === 2 && stage === 2) return 'modified'
  if (head === 1 && workdir === 2 && stage === 3) return 'modified'
  if (head === 0 && workdir === 2 && stage === 3) return 'added'
  if (head === 1 && workdir === 0 && stage === 1) return 'deleted'
  return null
}

/** Map a working-tree status to the coarser change type the diff view renders. */
function statusToChangeType(status: FileStatusType): FileChangeType {
  switch (status) {
    case 'deleted':
      return 'deleted'
    case 'modified':
      return 'modified'
    // 'added' and 'untracked' are both "new file" for diff purposes.
    default:
      return 'added'
  }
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
      const status = classifyStatusRow(head, workdir, stage)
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

  /** Read a file's content at HEAD, or null if it doesn't exist there / can't be read. */
  private async readHeadContent(dir: string, headOid: string | null, filepath: string): Promise<string | null> {
    if (!headOid) return null
    try {
      const { blob } = await git.readBlob({ fs, dir, oid: headOid, filepath })
      return Buffer.from(blob).toString('utf8')
    } catch {
      return null
    }
  }

  /** Read a file's working-tree content, or null if it's absent / unreadable. */
  private async readWorkdirContent(dir: string, filepath: string): Promise<string | null> {
    try {
      return await fsPromises.readFile(path.join(dir, filepath), 'utf8')
    } catch {
      return null
    }
  }

  /**
   * Build a human-readable, scenario-level diff of the uncommitted changes
   * (issue #81). For every changed file it gathers the HEAD content and the
   * working-tree content, then hands the pair to the pure `buildFileDiff` in
   * `@suisui/shared`, which renders `.feature` files as scenario/step changes and
   * falls back to a raw line diff for everything else.
   *
   * A pure-rename (a delete + add whose bytes are identical) is collapsed into a
   * single `renamed` entry so the review isn't cluttered with a phantom
   * delete/add pair.
   */
  async getDiff(localPath: string): Promise<WorkspaceDiffResult> {
    const dir = localPath
    await this.ensureRepoInitialized(localPath)

    const matrix = await git.statusMatrix({ fs, dir })
    const headOid = await git.resolveRef({ fs, dir, ref: 'HEAD' }).catch(() => null)

    interface Changed {
      path: string
      changeType: FileChangeType
      before: string | null
      after: string | null
    }

    const changes: Changed[] = []
    for (const [filepath, head, workdir, stage] of matrix) {
      const status = classifyStatusRow(head, workdir, stage)
      if (!status) continue
      const changeType = statusToChangeType(status)
      const before = changeType === 'added' ? null : await this.readHeadContent(dir, headOid, filepath)
      const after = changeType === 'deleted' ? null : await this.readWorkdirContent(dir, filepath)
      changes.push({ path: filepath, changeType, before, after })
    }

    // Pure-rename detection: a deleted file whose old content is byte-identical
    // to a newly-added file's content is the same file under a new path.
    const deletions = changes.filter((c) => c.changeType === 'deleted')
    const additions = changes.filter((c) => c.changeType === 'added')
    const paired = new Set<Changed>()
    const files = []

    for (const del of deletions) {
      if (del.before == null || del.before === '') continue
      const match = additions.find((add) => !paired.has(add) && add.after === del.before)
      if (match) {
        paired.add(del)
        paired.add(match)
        files.push(
          buildFileDiff({
            path: match.path,
            oldPath: del.path,
            changeType: 'renamed',
            before: del.before,
            after: match.after,
          })
        )
      }
    }

    for (const change of changes) {
      if (paired.has(change)) continue
      files.push(
        buildFileDiff({
          path: change.path,
          changeType: change.changeType,
          before: change.before,
          after: change.after,
        })
      )
    }

    // Stable, path-sorted order so the review list doesn't jump between calls.
    files.sort((a, b) => a.path.localeCompare(b.path))

    return { files }
  }

  /** List local branches and the currently checked-out one. */
  async listBranches(localPath: string): Promise<BranchListResult> {
    const dir = localPath
    await this.ensureRepoInitialized(localPath)
    const branches = (await git.listBranches({ fs, dir })).filter((b) => b && b !== 'HEAD')
    let current = 'main'
    try {
      current = (await git.currentBranch({ fs, dir, fullname: false })) ?? 'main'
    } catch {
      current = 'main'
    }
    // A freshly-initialized branch may not appear in listBranches until it has a commit.
    if (current && !branches.includes(current)) branches.push(current)
    return { current, branches: [...new Set(branches)].sort() }
  }

  /** Switch to an existing local branch. Fails if uncommitted changes would be overwritten. */
  async checkoutBranch(localPath: string, branch: string): Promise<void> {
    const dir = localPath
    await this.ensureRepoInitialized(localPath)
    const name = branch.trim()
    if (!name) throw new Error('Branch name is required')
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
