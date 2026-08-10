export interface GitCredentials {
  token: string
}

export interface GitWorkspaceParams {
  owner: string
  repo: string
  repoUrl: string
  branch: string
  localPath: string
  token?: string
}

export interface WorkspaceMetadata {
  owner: string
  repo: string
  branch: string
  remoteUrl: string
  lastPulledOid: string
}

export interface PullResult {
  updatedFiles: string[]
  conflicts: string[]
  headOid: string
}

export type FileStatusType = 'modified' | 'added' | 'deleted' | 'untracked'

export interface FileStatus {
  path: string
  status: FileStatusType
}

export interface WorkspaceStatusResult {
  branch: string
  hasRemote: boolean
  fullStatus: FileStatus[]
  filteredStatus: FileStatus[]
  counts: {
    modified: number
    added: number
    deleted: number
    untracked: number
  }
}

export interface BranchListResult {
  /** The currently checked-out branch. */
  current: string
  /** All local branch names (includes `current`), sorted. */
  branches: string[]
  /** Remote-tracking branch names on `origin` (short names, no `origin/` prefix), sorted. */
  remoteBranches: string[]
}

export interface CreatePullRequestOptions {
  /** PR title. Required. */
  title: string
  /** PR description (Markdown). Optional. */
  body?: string
  /** Target branch the changes should merge into (e.g. `main`). */
  base: string
  /** Source branch that carries the changes (usually the current branch). */
  head: string
}

export interface PullRequestResult {
  /** The PR number assigned by GitHub. */
  number: number
  /** The PR's web URL (`html_url`). */
  url: string
  /** The PR title as stored on GitHub. */
  title: string
  /** The PR state (`open`, `closed`, …). */
  state: string
}

export interface CommitPushOptions {
  message: string
  authorName?: string
  authorEmail?: string
  paths?: string[]
}

export interface CommitPushResult {
  commitOid: string
  pushed: boolean
}

export interface CloneProgress {
  phase: string
  loaded: number
  total: number
}

export class WorkspaceNotFoundError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'WorkspaceNotFoundError'
  }
}

export class GitAuthError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'GitAuthError'
  }
}

export class MergeConflictError extends Error {
  public conflicts: string[]
  constructor(message: string, conflicts: string[] = []) {
    super(message)
    this.name = 'MergeConflictError'
    this.conflicts = conflicts
  }
}

export class RemoteDivergedError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'RemoteDivergedError'
  }
}
