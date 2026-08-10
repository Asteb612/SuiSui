import type { WorkspaceInfo, WorkspaceValidation, BddDetectionResult } from '../types/workspace'
import type { FeatureFile, Scenario, FeatureTreeNode } from '../types/feature'
import type { StepCatalogResult, CatalogStep, GenerateCatalogOptions, StepSourceLocation } from '../types/step-catalog'
import type { ValidationResult } from '../types/validation'
import type { BatchRunOptions, BatchRunResult, WorkspaceTestInfo } from '../types/runner'
import type { AppSettings } from '../types/settings'
import type { WorkspaceVariable } from '../types/variables'
import type { NodeRuntimeInfo, NodeExtractionResult } from '../types/node'
import type { DependencyStatus, DependencyInstallResult, PackageJsonCheckResult } from '../types/dependency'
import type { GitWorkspaceParams, GitCredentials, WorkspaceMetadata, PullResult, WorkspaceStatusResult, CommitPushOptions, CommitPushResult, BranchListResult, CreatePullRequestOptions, PullRequestResult } from '../types/gitWorkspace'
import type { AIProviderConfig, AIProviderStatus, AIStatusTarget, AIGenerationRequest, AIStreamChunk, AIStreamDone, AIStreamError } from '../types/ai'
import type {
  RecorderStartOptions,
  RecorderSession,
  RecordedAction,
  PickedElement,
  PickRequest,
  RecorderAssertionRequest,
  RecorderStatus,
  RecorderError,
  LocatorReference,
  LocatorValidationResult,
} from '../types/recorder'
import type { UpdateState, UpdatePreferences } from '../types/update'
import type { RunProgressEvent, LiveRunState, PersistedRunSnapshot } from '../types/run-progress'
import type { SearchResponse, SearchIndexStatus } from '../types/search'
import type { TagIndex, BulkTagRequest, BulkTagResult } from '../types/tags'

export interface WorkspaceSelectResult {
  workspace: WorkspaceInfo | null
  validation: WorkspaceValidation | null
  selectedPath: string | null
}

export interface ElectronAPI {
  workspace: {
    get: () => Promise<WorkspaceInfo | null>
    set: (path: string, gitRoot?: string) => Promise<WorkspaceValidation>
    select: () => Promise<WorkspaceSelectResult>
    validate: (path: string) => Promise<WorkspaceValidation>
    init: (path: string) => Promise<WorkspaceInfo>
    detectBdd: (clonePath: string) => Promise<BddDetectionResult>
    /** Base URL derived from the workspace's Playwright config, or null. */
    getBaseUrl: () => Promise<string | null>
  }

  features: {
    list: () => Promise<FeatureFile[]>
    read: (relativePath: string) => Promise<string>
    write: (relativePath: string, content: string) => Promise<void>
    delete: (relativePath: string) => Promise<void>
    getTree: () => Promise<FeatureTreeNode[]>
    createFolder: (relativePath: string) => Promise<void>
    renameFolder: (oldPath: string, newPath: string) => Promise<void>
    deleteFolder: (relativePath: string) => Promise<void>
    rename: (oldPath: string, newPath: string) => Promise<void>
    move: (filePath: string, newFolderPath: string) => Promise<void>
    copy: (sourcePath: string, targetPath: string) => Promise<void>
  }

  stepCatalog: {
    generate: (options?: GenerateCatalogOptions) => Promise<StepCatalogResult>
    getCached: () => Promise<StepCatalogResult | null>
    clearCache: () => Promise<void>
    getStep: (id: string) => Promise<CatalogStep | null>
  }

  validate: {
    scenario: (scenario: Scenario) => Promise<ValidationResult>
  }

  runner: {
    runBatch: (options: BatchRunOptions) => Promise<BatchRunResult>
    getWorkspaceTests: () => Promise<WorkspaceTestInfo>
    stop: () => Promise<void>
    /**
     * Snapshot the last run's HTML report into the given scope ('global' or a feature
     * path), start the report server, and return the scope's report URL (embedded in-app).
     */
    showReport: (scope: string) => Promise<string>
    onRunnerLog: (callback: (line: string) => void) => void
    offRunnerLog: () => void
    /**
     * Subscribe to live execution progress; returns an unsubscribe fn.
     *
     * Events describe only what CHANGED. The full step list for a scenario comes
     * from the feature file — a step present there with no event is pending.
     */
    onProgress: (callback: (event: RunProgressEvent) => void) => () => void
    /** Persist the finished run's per-step outcomes under `<workspace>/.app/`. */
    saveLastRun: (live: LiveRunState, scopeId: string) => Promise<void>
    /** The last run's outcomes, or null when there is none to restore. */
    getLastRun: () => Promise<PersistedRunSnapshot | null>
  }

  settings: {
    get: () => Promise<AppSettings>
    set: (settings: Partial<AppSettings>) => Promise<void>
    reset: () => Promise<void>
  }

  variables: {
    /** All user-defined variables/secrets (available to every feature at run time). */
    get: () => Promise<WorkspaceVariable[]>
    set: (variables: WorkspaceVariable[]) => Promise<void>
  }

  app: {
    getVersion: () => Promise<string>
    openExternal: (url: string) => Promise<void>
    /** Open a step definition's source at the given file/line in the editor. */
    openInEditor: (location: StepSourceLocation) => Promise<void>
  }

  node: {
    ensureRuntime: () => Promise<NodeExtractionResult>
    getInfo: () => Promise<NodeRuntimeInfo | null>
  }

  deps: {
    checkStatus: () => Promise<DependencyStatus>
    checkPackageJson: () => Promise<PackageJsonCheckResult>
    ensureRequired: () => Promise<PackageJsonCheckResult>
    install: () => Promise<DependencyInstallResult>
    /** Stream the install's output line by line while it runs. */
    onDepsLog: (callback: (line: string) => void) => void
    offDepsLog: () => void
  }

  gitWorkspace: {
    cloneOrOpen: (params: GitWorkspaceParams) => Promise<WorkspaceMetadata>
    pull: (localPath: string, credentials?: GitCredentials) => Promise<PullResult>
    status: (localPath: string) => Promise<WorkspaceStatusResult>
    commitAndPush: (localPath: string, credentials: GitCredentials | undefined, options: CommitPushOptions) => Promise<CommitPushResult>
    listBranches: (localPath: string) => Promise<BranchListResult>
    checkoutBranch: (localPath: string, branch: string) => Promise<void>
    createBranch: (localPath: string, branch: string) => Promise<void>
    /** Open a pull request on `origin` using the stored GitHub token. */
    createPullRequest: (
      localPath: string,
      credentials: GitCredentials | undefined,
      options: CreatePullRequestOptions
    ) => Promise<PullRequestResult>
  }

  gitCredentials: {
    save: (workspacePath: string, credentials: GitCredentials) => Promise<void>
    get: (workspacePath: string) => Promise<GitCredentials | null>
    delete: (workspacePath: string) => Promise<void>
  }

  ai: {
    // config / credentials / status (invoke)
    getConfig: () => Promise<AIProviderConfig>
    setConfig: (config: AIProviderConfig) => Promise<void>
    /** Write-only: the key is never read back to the renderer. */
    setKey: (apiKey: string) => Promise<void>
    clearKey: () => Promise<void>
    /** With a target → probe that provider WITHOUT persisting (FR-021); omitted → test the configured provider (FR-004). */
    status: (target?: AIStatusTarget) => Promise<AIProviderStatus>

    // streaming generation
    start: (req: AIGenerationRequest) => Promise<{ accepted: true }>
    cancel: (requestId: string) => Promise<void>

    // subscriptions (return an unsubscribe fn — call on onUnmounted)
    onChunk: (callback: (chunk: AIStreamChunk) => void) => () => void
    onDone: (callback: (done: AIStreamDone) => void) => () => void
    onError: (callback: (err: AIStreamError) => void) => () => void
  }

  recorder: {
    start: (options: RecorderStartOptions) => Promise<{ accepted: true; session: RecorderSession }>
    stop: () => Promise<void>
    pause: () => Promise<void>
    resume: () => Promise<void>
    /** Arm SuiSui's own element picker (replaces Playwright's overlay). */
    pick: (request: PickRequest) => Promise<{ accepted: true; pickId: string }>
    cancelPick: () => Promise<void>
    highlight: (locator: LocatorReference) => Promise<void>
    validateLocator: (locator: LocatorReference) => Promise<LocatorValidationResult>
    /** Add an explicit assertion; it arrives back via `onAction`. */
    addAssertion: (request: RecorderAssertionRequest) => Promise<void>

    // subscriptions (return an unsubscribe fn — call on onUnmounted)
    onAction: (callback: (action: RecordedAction) => void) => () => void
    onActionUpdated: (callback: (action: RecordedAction) => void) => () => void
    onPicked: (callback: (picked: PickedElement) => void) => () => void
    onStatus: (callback: (status: RecorderStatus) => void) => () => void
    onError: (callback: (error: RecorderError) => void) => () => void
  }

  update: {
    /** Trigger a check now (FR-006). Resolves with the resulting state snapshot. */
    check: () => Promise<UpdateState>
    /** Start downloading an available update (FR-002). No-op unless phase is 'available'. */
    download: () => Promise<UpdateState>
    /**
     * Apply a downloaded update now by relaunching (FR-004). Only valid when phase is
     * 'downloaded'. Triggered ONLY by explicit user action (FR-011).
     */
    quitAndInstall: () => Promise<void>
    /** Current snapshot, incl. currentVersion + capability (FR-007, FR-016). */
    getState: () => Promise<UpdateState>
    /** Read persisted update preferences (FR-014). */
    getPreferences: () => Promise<UpdatePreferences>
    /** Update and persist preferences; returns the saved value (FR-014). */
    setPreferences: (prefs: Partial<UpdatePreferences>) => Promise<UpdatePreferences>
    /** Subscribe to state-change pushes; returns an unsubscribe fn. */
    onStateChanged: (callback: (state: UpdateState) => void) => () => void
  }

  search: {
    /**
     * Query the workspace search index (feature 009).
     *
     * `requestId` is echoed back in the response so the caller can discard
     * results for a superseded query. An empty or whitespace-only `text`
     * resolves to an empty result set without scanning.
     */
    query: (requestId: number, text: string) => Promise<SearchResponse>
    /** Current index state — used on mount to render the correct initial UI. */
    getStatus: () => Promise<SearchIndexStatus>
    /** Subscribe to index-state pushes; returns an unsubscribe fn. */
    onIndexStatus: (callback: (status: SearchIndexStatus) => void) => () => void
  }

  tags: {
    /**
     * Workspace-wide tag index (feature 010). Includes per-tag usages, so the
     * renderer never needs a second round-trip to show what a count refers to.
     */
    getIndex: () => Promise<TagIndex>
    /**
     * Apply a bulk add/remove. Returns a per-scenario outcome AND the rebuilt
     * index, so displayed counts can never lag the change that produced them.
     */
    applyBulk: (request: BulkTagRequest) => Promise<BulkTagResult>
    /** Subscribe to index changes; returns an unsubscribe fn. */
    onIndexChanged: (callback: (index: TagIndex) => void) => () => void
  }
}

declare global {
  interface Window {
    api: ElectronAPI
  }
}
