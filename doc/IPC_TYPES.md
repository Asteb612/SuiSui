# SuiSui IPC & Types Documentation

## Overview

The `@suisui/shared` package contains all shared types and IPC contracts between the Electron main process and renderer process. Located in `packages/shared/`.

## Package Structure

```
packages/shared/
├── src/
│   ├── types/           # Type definitions (11 files)
│   │   ├── workspace.ts
│   │   ├── feature.ts
│   │   ├── step.ts
│   │   ├── validation.ts
│   │   ├── runner.ts
│   │   ├── git.ts
│   │   ├── gitWorkspace.ts  # isomorphic-git types
│   │   ├── settings.ts
│   │   ├── command.ts
│   │   ├── github.ts
│   │   └── github.ts        # GitHub auth & repo types
│   ├── ipc/             # IPC communication contracts
│   │   ├── channels.ts
│   │   └── api.ts
│   └── index.ts         # Package exports
├── dist/                # Compiled outputs
├── tsconfig.json
└── package.json
```

## Build Configuration

The shared package builds to both ESM and CommonJS formats:

```json
{
  "exports": {
    ".": {
      "import": "./dist/esm/index.js",
      "require": "./dist/cjs/index.js"
    }
  }
}
```

---

## IPC Channels

**Location:** `src/ipc/channels.ts`

All IPC channel names as constants:

```typescript
export const IPC_CHANNELS = {
  // Workspace
  WORKSPACE_GET: 'workspace:get',
  WORKSPACE_SET: 'workspace:set',
  WORKSPACE_SELECT: 'workspace:select',
  WORKSPACE_VALIDATE: 'workspace:validate',

  // Features
  FEATURES_LIST: 'features:list',
  FEATURES_READ: 'features:read',
  FEATURES_WRITE: 'features:write',
  FEATURES_DELETE: 'features:delete',

  // Steps
  STEPS_EXPORT: 'steps:export',
  STEPS_GET_CACHED: 'steps:getCached',
  STEPS_GET_DECORATORS: 'steps:getDecorators',

  // Validation
  VALIDATION_SCENARIO: 'validation:scenario',

  // Runner
  RUNNER_RUN_HEADLESS: 'runner:runHeadless',
  RUNNER_RUN_UI: 'runner:runUI',
  RUNNER_STOP: 'runner:stop',

  // Git
  GIT_STATUS: 'git:status',
  GIT_PULL: 'git:pull',
  GIT_COMMIT_PUSH: 'git:commitPush',

  // Settings
  SETTINGS_GET: 'settings:get',
  SETTINGS_SET: 'settings:set',
  SETTINGS_RESET: 'settings:reset',

  // App
  APP_GET_VERSION: 'app:getVersion',
  APP_OPEN_EXTERNAL: 'app:openExternal',

  // Git Workspace (isomorphic-git)
  GIT_WS_CLONE_OR_OPEN: 'gitws:cloneOrOpen',
  GIT_WS_PULL: 'gitws:pull',
  GIT_WS_STATUS: 'gitws:status',
  GIT_WS_DIFF: 'gitws:diff',
  GIT_WS_COMMIT_PUSH: 'gitws:commitPush',

  // GitHub Auth
  GITHUB_SAVE_TOKEN: 'github:saveToken',
  GITHUB_GET_TOKEN: 'github:getToken',
  GITHUB_DELETE_TOKEN: 'github:deleteToken',
  GITHUB_VALIDATE_TOKEN: 'github:validateToken',
  GITHUB_DEVICE_FLOW_START: 'github:deviceFlowStart',
  GITHUB_DEVICE_FLOW_POLL: 'github:deviceFlowPoll',
  GITHUB_GET_USER: 'github:getUser',
  GITHUB_LIST_REPOS: 'github:listRepos',
} as const
```

---

## ElectronAPI Interface

**Location:** `src/ipc/api.ts`

Defines the complete API exposed to the renderer:

```typescript
export interface ElectronAPI {
  // Workspace
  workspace: {
    get(): Promise<WorkspaceInfo | null>
    set(path: string): Promise<void>
    select(): Promise<WorkspaceInfo | null>
    validate(path: string): Promise<WorkspaceValidation>
  }

  // Features
  features: {
    list(): Promise<FeatureFile[]>
    read(path: string): Promise<string>
    write(path: string, content: string): Promise<void>
    delete(path: string): Promise<void>
  }

  // Steps
  steps: {
    export(): Promise<StepExportResult>
    getCached(): Promise<StepDefinition[] | null>
    getDecorators(): Promise<DecoratorDefinition[]>
  }

  // Validation
  validation: {
    scenario(scenario: Scenario): Promise<ValidationResult>
  }

  // Runner
  runner: {
    runHeadless(options?: RunOptions): Promise<RunResult>
    runUI(options?: RunOptions): Promise<RunResult>
    stop(): Promise<void>
  }

  // Git
  git: {
    status(): Promise<GitStatusResult>
    pull(): Promise<GitOperationResult>
    commitPush(message: string): Promise<GitOperationResult>
  }

  // Settings
  settings: {
    get(): Promise<AppSettings>
    set(settings: Partial<AppSettings>): Promise<void>
    reset(): Promise<void>
  }

  // App
  app: {
    getVersion(): Promise<string>
    openExternal(url: string): Promise<void>
  }

  // Git Workspace (isomorphic-git)
  gitWorkspace: {
    cloneOrOpen(params: GitWorkspaceParams): Promise<WorkspaceMetadata>
    pull(localPath: string, token: string): Promise<PullResult>
    status(localPath: string): Promise<WorkspaceStatusResult>
    /** Human-readable pre-commit diff: scenario-level for `.feature`, raw text otherwise. */
    diff(localPath: string): Promise<WorkspaceDiffResult>
    commitAndPush(
      localPath: string,
      token: string,
      options: CommitPushOptions
    ): Promise<CommitPushResult>
  }

  // GitHub Auth
  github: {
    saveToken(token: string): Promise<void>
    getToken(): Promise<string | null>
    deleteToken(): Promise<void>
    validateToken(token: string): Promise<GithubUser>
    deviceFlowStart(): Promise<DeviceFlowResponse>
    deviceFlowPoll(deviceCode: string): Promise<DeviceFlowPollResult>
    getUser(token: string): Promise<GithubUser>
    listRepos(token: string): Promise<GithubRepo[]>
  }
}

// Global window augmentation
declare global {
  interface Window {
    api: ElectronAPI
  }
}
```

---

## Type Definitions

### Workspace Types

**Location:** `src/types/workspace.ts`

```typescript
export interface WorkspaceInfo {
  path: string
  name: string
  isValid: boolean
  hasFeaturesDir: boolean
  hasPackageJson: boolean
}

export interface WorkspaceValidation {
  isValid: boolean
  errors: string[]
}
```

---

### Feature Types

**Location:** `src/types/feature.ts`

```typescript
export interface FeatureFile {
  path: string
  name: string
  relativePath: string
  content?: string
}

export interface FeatureTreeNode {
  type: 'folder' | 'file'
  name: string
  relativePath: string
  children?: FeatureTreeNode[] // For folders
  feature?: FeatureFile // For files
}

export interface Scenario {
  name: string
  tags?: string[]
  steps: ScenarioStep[]
  examples?: ExampleTable // When present, this is a Scenario Outline
}

export interface ExampleTable {
  columns: string[]
  rows: ExampleRow[]
}

export interface ExampleRow {
  [column: string]: string
}

export interface ScenarioStep {
  id: string // Unique ID
  keyword: 'Given' | 'When' | 'Then' | 'And' | 'But'
  pattern: string // Step pattern with placeholders
  args: StepArg[] // Argument values
}

export interface StepArg {
  name: string
  value: string
  type: 'string' | 'int' | 'float' | 'word' | 'any' | 'enum' | 'table'
  enumValues?: string[] // For enum args: available options
  tableColumns?: string[] // For table args: column headers
}

export interface Feature {
  name: string
  description?: string
  tags?: string[]
  background?: ScenarioStep[]
  scenarios: Scenario[]
}
```

**DataTable args:** When `type` is `'table'`, the `value` field contains a JSON-serialized array of row objects (e.g., `[{"Field":"Name","Value":"John"}]`), and `tableColumns` lists the column names in order (e.g., `["Field", "Value"]`).

---

### Step Types

**Location:** `src/types/step.ts`

```typescript
export type StepKeyword = 'Given' | 'When' | 'Then' | 'And' | 'But'

export interface StepDefinition {
  id: string // Unique hash
  keyword: StepKeyword
  pattern: string // e.g., "I click on {string}"
  location: string // Source file path
  args: StepArgDefinition[]
  decorator?: string
  isGeneric?: boolean // True for default generic.steps.ts steps
}

export interface StepArgDefinition {
  name: string // Extracted from {int:name} or generated (arg0, arg1, ...)
  type: 'string' | 'int' | 'float' | 'word' | 'any' | 'enum' | 'table'
  required: boolean
  enumValues?: string[] // For enum: available options
  tableColumns?: string[] // For table: column headers
}

export interface DecoratorDefinition {
  name: string
  description?: string
  location: string
  tags?: string[]
}

export interface StepExportResult {
  steps: StepDefinition[]
  decorators: DecoratorDefinition[]
  exportedAt: string // ISO timestamp
}

// Generic steps are created as real step definition files in the workspace
// during workspace initialization. See features/steps/generic.steps.ts
// They are exported along with other project steps via bddgen.
```

**Table patterns:** A step definition like `'I fill in the form with the following data (Field, Value):'` declares a DataTable arg. The `(Field, Value)` suffix specifies column names and is stripped during regex matching and Gherkin text resolution.

---

### Validation Types

**Location:** `src/types/validation.ts`

```typescript
export type ValidationSeverity = 'error' | 'warning' | 'info'

export interface ValidationIssue {
  severity: ValidationSeverity
  message: string
  stepId?: string // Related step ID
  field?: string // Related field name
}

export interface ValidationResult {
  isValid: boolean // No errors (warnings allowed)
  issues: ValidationIssue[]
}
```

---

### Runner Types

**Location:** `src/types/runner.ts`

```typescript
export type RunMode = 'headless' | 'ui'

export type RunStatus = 'idle' | 'running' | 'passed' | 'failed' | 'error'

export interface RunOptions {
  mode?: RunMode
  featurePath?: string // Filter by feature file
  scenarioName?: string // Filter by scenario (--grep)
}

export interface RunResult {
  status: RunStatus
  exitCode: number
  stdout: string
  stderr: string
  duration: number // Milliseconds
  reportPath?: string // Path to HTML report
}
```

---

### Git Types

**Location:** `src/types/git.ts`

```typescript
export type GitStatus = 'clean' | 'dirty' | 'untracked' | 'error'

export interface GitStatusResult {
  status: GitStatus
  branch: string
  ahead: number // Commits ahead of remote
  behind: number // Commits behind remote
  modified: string[] // Modified file paths
  untracked: string[] // Untracked file paths
  staged: string[] // Staged file paths
  hasRemote: boolean // Whether an origin remote is configured
}

export interface GitOperationResult {
  success: boolean
  message: string
  error?: string
}
```

---

### Git Workspace Types

**Location:** `src/types/gitWorkspace.ts`

```typescript
export interface GitWorkspaceParams {
  owner: string
  repo: string
  repoUrl: string
  branch: string
  localPath: string
  token: string
  username?: string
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
  fullStatus: FileStatus[]
  filteredStatus: FileStatus[]
  counts: { modified: number; added: number; deleted: number; untracked: number }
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
```

**Error Classes:** `WorkspaceNotFoundError`, `GitAuthError`, `MergeConflictError`, `RemoteDivergedError`

---

### GitHub Types

**Location:** `src/types/github.ts`

```typescript
export interface GithubUser {
  login: string
  avatarUrl: string
  name: string | null
}

export interface GithubRepo {
  owner: string
  name: string
  fullName: string
  cloneUrl: string
  defaultBranch: string
  private: boolean
}

export interface DeviceFlowResponse {
  deviceCode: string
  userCode: string
  verificationUri: string
  expiresIn: number
  interval: number
}

export interface DeviceFlowPollResult {
  status: 'pending' | 'complete' | 'expired' | 'error'
  token?: string
  error?: string
}
```

---

### Settings Types

**Location:** `src/types/settings.ts`

```typescript
export interface AppSettings {
  workspacePath: string | null
  recentWorkspaces: string[]
  theme: 'light' | 'dark' | 'system'
  editorFontSize: number
  autoSave: boolean
  showLineNumbers: boolean
}

export const DEFAULT_SETTINGS: AppSettings = {
  workspacePath: null,
  recentWorkspaces: [],
  theme: 'system',
  editorFontSize: 14,
  autoSave: true,
  showLineNumbers: true,
}
```

---

### Command Types

**Location:** `src/types/command.ts`

```typescript
export interface CommandResult {
  code: number // Exit code
  stdout: string
  stderr: string
}

export interface CommandOptions {
  cwd?: string // Working directory
  env?: Record<string, string>
  timeout?: number // Milliseconds (default 60000)
}
```

---

## Adding New Types

1. Create or update type file in `packages/shared/src/types/`
2. Export from `packages/shared/src/index.ts`
3. Run `pnpm build` in shared package
4. Import in desktop app: `import { TypeName } from '@suisui/shared'`

## Adding New IPC Channels

1. Add channel constant in `packages/shared/src/ipc/channels.ts`
2. Add method signature in `packages/shared/src/ipc/api.ts`
3. Implement handler in `apps/desktop/electron/ipc/handlers.ts`
4. Expose in preload: `apps/desktop/electron/preload.ts`
5. Rebuild shared package: `pnpm build`

## AI channels (`AI_*`) and the `ai` API group

AI types live in `packages/shared/src/types/ai.ts` (`AIProviderType`,
`AIProviderConfig`, `AIProviderStatus`, `AIStatusTarget`, `AIRequestContext`,
`AIGenerationRequest`, `AIStreamChunk/Done/Error`, `AIGenerationResult`). The
provider config persists on `AppSettings.aiProvider`.

**Invoke channels** (request/response): `AI_CONFIG_GET` / `AI_CONFIG_SET`,
`AI_KEY_SET` (write-only — the key is never read back to the renderer) / `AI_KEY_CLEAR`,
`AI_STATUS`, `AI_START`, `AI_CANCEL`.

**Streaming** is a hybrid: the renderer calls `ai.start(req)` (invoke, returns
`{ accepted: true }`), then the main process pushes `AI_CHUNK` / `AI_DONE` / `AI_ERROR`
via `webContents.send`. `ai.onChunk/onDone/onError` register listeners and return an
unsubscribe function. Each in-flight request has an `AbortController` keyed by
`requestId`; `ai.cancel(requestId)` aborts it (emitting `AI_DONE` with
`finishReason: 'aborted'`). The `ElectronAPI.ai` group's `status(target?: AIStatusTarget)`
takes an **optional probe target** — with it, the main process detects a provider
_without persisting_ a config change (FR-021); without it, it tests the configured
provider (FR-004).

Results (`AIGenerationResult`: gherkin / suggestedStep / suggestedArgs / explanation +
validation) are **assembled in the renderer** after the stream completes — reconciliation
(`app/utils/aiMatch.ts`, `aiArgs.ts`) and validation happen renderer-side.

## Related Documentation

- [ARCHITECTURE.md](./ARCHITECTURE.md) - Overall architecture
- [SERVICES.md](./SERVICES.md) - Backend services
- [FRONTEND.md](./FRONTEND.md) - Frontend components

## Step Catalog channels (feature 006-step-catalog)

| Constant                   | Value                | Signature                                                          |
| -------------------------- | -------------------- | ------------------------------------------------------------------ |
| `STEP_CATALOG_GENERATE`    | `catalog:generate`   | `(options?: GenerateCatalogOptions) => Promise<StepCatalogResult>` |
| `STEP_CATALOG_GET_CACHED`  | `catalog:getCached`  | `() => Promise<StepCatalogResult \| null>`                         |
| `STEP_CATALOG_CLEAR_CACHE` | `catalog:clearCache` | `() => Promise<void>`                                              |
| `STEP_CATALOG_GET_STEP`    | `catalog:getStep`    | `(id: string) => Promise<CatalogStep \| null>`                     |

Exposed as `window.api.stepCatalog.{generate,getCached,clearCache,getStep}`.
The handler validates input: `getStep` requires a non-empty string id;
`generate` options must be workspace-relative globs (no absolute paths or `..`).
Serializable types (`StepCatalogResult`, `CatalogStep`, `CatalogParameter`,
`CatalogDiagnostic`, `GenerateCatalogOptions`, …) live in
`packages/shared/src/types/step-catalog.ts`.

## Recorder channels (`recorder:*`, feature 007-native-recorder)

Streaming pattern (like the AI channels): `recorder:start` returns
`{ accepted:true, session }` immediately, then events are pushed via
`webContents.send`.

- **Request/response (invoke)**: `recorder:start`, `stop`, `pause`, `resume`,
  `pick`, `cancelPick`, `highlight`, `validateLocator`, `addAssertion`.
- **Events (main→renderer)**: `recorder:action`, `actionUpdated`, `picked`,
  `status`, `error`. Preload exposes `onXxx(cb) => unsubscribe` (per-listener
  `removeListener`, like AI).
- **`app:openInEditor`** — open a `StepSourceLocation` (US5).

All payloads are validated in `handlers.ts` (`validateRecorderStartOptions`,
`validatePickRequest`, `validateLocatorReference`, `validateAssertionRequest`,
`validateStepLocation`); the workspace root comes from `WorkspaceService`, never
the renderer; **secret values never cross IPC** (redacted in the child).
Serializable types (`RecordedAction`, `LocatorReference`, `LocatorCandidate`,
`StepMatch`, `PickedElement`, `RecorderAssertionRequest`, `AssertionSuggestion`,
`RecorderStatus`, `RecorderError`, `RecorderLocatorSettings`, …) live in
`packages/shared/src/types/recorder.ts`. `AppSettings` gained `recorderAiEnabled`

- `recorderLocatorSettings`.

## Update channels (`update:*`, feature 008-auto-update)

Invoke channels: `UPDATE_CHECK`, `UPDATE_DOWNLOAD`, `UPDATE_QUIT_AND_INSTALL`,
`UPDATE_GET_STATE`, `UPDATE_GET_PREFERENCES`, `UPDATE_SET_PREFERENCES`.
Push (webContents.send): `UPDATE_STATE_CHANGED` — a full serializable `UpdateState`
snapshot on every transition (the renderer replaces its state; no deltas).

`api.update`:

```ts
update: {
  check(): Promise<UpdateState>
  download(): Promise<UpdateState>
  quitAndInstall(): Promise<void>        // explicit user action only (FR-011)
  getState(): Promise<UpdateState>
  getPreferences(): Promise<UpdatePreferences>
  setPreferences(prefs: Partial<UpdatePreferences>): Promise<UpdatePreferences>
  onStateChanged(cb: (state: UpdateState) => void): () => void   // returns unsubscribe
}
```

Types (`@suisui/shared`, `types/update.ts` — the SSoT, since they cross IPC):
`UpdatePhase` (`idle|checking|up-to-date|available|downloading|downloaded|error|unsupported`),
`UpdateInfo`, `UpdateProgress`, `UpdateError`+`UpdateErrorCode`, `UpdaterCapability`,
`UpdatePreferences` (+`DEFAULT_UPDATE_PREFERENCES`), and `UpdateState`. `AppSettings`
gains `updatePreferences?` and `lastSeenVersion?`.

## Search channels (`search:*`, feature 009-global-search)

| Channel              | Direction       | Signature                                                         |
| -------------------- | --------------- | ----------------------------------------------------------------- |
| `search:query`       | invoke          | `query(requestId: number, text: string): Promise<SearchResponse>` |
| `search:getStatus`   | invoke          | `getStatus(): Promise<SearchIndexStatus>`                         |
| `search:indexStatus` | main → renderer | `onIndexStatus(cb): () => void` (returns unsubscribe)             |

Types live in `packages/shared/src/types/search.ts`: `SearchResult`, `SearchResponse`,
`SearchIndexStatus`, `SearchResultType` (`'feature' | 'scenario'`), `MatchedField`,
`MatchRange`, `FeatureOutline`, and `MAX_SEARCH_RESULTS` (100).

Notes:

- **`requestId` is echoed back** so the renderer can discard a superseded response.
  Debouncing alone does not prevent out-of-order resolution — the id check is the actual
  correctness mechanism.
- **`MatchRange` offsets index the original display text**, so `normalize()` in
  `@suisui/shared/search/matcher` must preserve length. A transform that collapses
  characters (`ß` → `ss`) silently corrupts highlighting for non-ASCII text.
- **There is no `search:rebuild` channel** on purpose: the workspace handlers
  (`WORKSPACE_SET` / `WORKSPACE_SELECT` / `WORKSPACE_INIT`) trigger a rebuild internally
  and the renderer learns the index is ready from the `search:indexStatus` push.
- The renderer supplies only `requestId` and `text`, both validated at the handler
  boundary. Query text is matched literally and never compiled into a RegExp.

## Tag channels (`tags:*`, feature 010-tag-management)

| Channel             | Direction       | Signature                                                    |
| ------------------- | --------------- | ------------------------------------------------------------ |
| `tags:getIndex`     | invoke          | `getIndex(): Promise<TagIndex>`                              |
| `tags:applyBulk`    | invoke          | `applyBulk(request: BulkTagRequest): Promise<BulkTagResult>` |
| `tags:indexChanged` | main → renderer | `onIndexChanged(cb): () => void` (returns unsubscribe)       |

Types live in `packages/shared/src/types/tags.ts`: `TagSummary`, `TagUsage`, `TagOrigin`,
`TagIndex`, `BulkTagRequest`, `BulkTagResult`, `TagWriteOutcome`.

Notes:

- `getIndex` ships **usages with the index**, so the detail list can never disagree with
  the count beside it, and clicking a tag costs no round-trip.
- `applyBulk` returns the **rebuilt index** alongside the outcomes, so displayed counts
  cannot lag the change that produced them.
- `applyBulk` is the only write-capable channel here. Its validator rejects an invalid tag
  name **before any file is touched** (a name with whitespace would split into two tags on
  the next parse; one with `#` would comment out the rest of the line), and rejects any
  `relativePath` that is absolute or escapes the features directory.
- There is deliberately **no `tags:runTag`** — running a tag reuses the existing
  tag-filtered batch run.

## `runner:progress` (feature 011-live-run-progress)

Main → renderer push carrying live per-step execution events.

| Channel           | Direction       | Payload            |
| ----------------- | --------------- | ------------------ |
| `runner:progress` | main → renderer | `RunProgressEvent` |

```ts
runner: {
  /** Subscribe to live progress. Returns an unsubscribe fn. */
  onProgress(callback: (event: RunProgressEvent) => void): () => void
}
```

Uses the unsubscribe-returning shape (as `update`/`recorder`/`search` do), not the older
`onRunnerLog`/`offRunnerLog` pair.

`RunProgressEvent` is a discriminated union (`runStart`, `testStart`, `stepStart`,
`stepEnd`, `testEnd`, `runEnd`) defined in `@suisui/shared/types/run-progress.ts`.
Events are produced by a reporter running in the user's own Playwright process, so they
are treated as **untrusted input**: `parseProgressLine` type-checks every field, returns
`null` for anything unrecognized, and never throws.

`testStart` carries two locators, because a run can mix Gherkin tests with plain
Playwright specs: `relativePath` (the `.feature`, **empty** when the test is not
Gherkin) and the optional `specPath` (source file relative to Playwright's `rootDir`,
present **only** for non-Gherkin tests). `specPath` is optional in the wire format too —
a workspace can still hold a reporter copy from an older SuiSui.

**Removed in this feature**: `runner:runHeadless` and `runner:runUI`. Their only caller
was UI that could not be reached (see FRONTEND.md). Single-scenario runs go through
`runner:runBatch` with `featurePaths`/`nameFilter`, which is what the quick-run button
already used.
