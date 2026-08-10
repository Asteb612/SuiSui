# SuiSui Frontend Documentation

## Overview

The frontend is a Nuxt 4 (Vue 3) single-page application running in Electron's renderer process. Located in `apps/desktop/app/`.

## Technology Stack

| Technology | Version | Purpose                  |
| ---------- | ------- | ------------------------ |
| Nuxt       | 3.15.0  | Framework (SSR disabled) |
| Vue        | 3.5.0   | Reactive UI framework    |
| Pinia      | Latest  | State management         |
| PrimeVue   | 4.2.0   | UI component library     |
| PrimeFlex  | Latest  | CSS utility framework    |
| PrimeIcons | Latest  | Icon library             |

## Directory Structure

```
apps/desktop/app/
├── components/              # Vue SFC components
│   ├── BackgroundSection.vue    # Background steps editor
│   ├── ExamplesEditor.vue       # Scenario Outline examples
│   ├── FeatureList.vue          # Simple feature list
│   ├── FeatureTree.vue          # Tree-based feature browser
│   ├── GitPanel.vue             # Git operations panel
│   ├── GithubConnect.vue        # GitHub auth & clone dialog
│   ├── NewScenarioDialog.vue    # Create scenario dialog
│   ├── ScenarioBuilder.vue      # Main scenario editor
│   ├── StepAddDialog.vue        # Add step dialog
│   ├── StepRow.vue              # Individual step display
│   ├── StepSelector.vue         # Step definition browser
│   ├── TableEditor.vue          # DataTable argument editor
│   ├── TagsEditor.vue           # Tag management
│   ├── TreeNodeItem.vue         # Recursive tree node
│   └── ValidationPanel.vue      # Validation & runner
├── pages/                   # Nuxt pages
│   └── index.vue            # Main application page
├── stores/                  # Pinia stores
│   ├── workspace.ts
│   ├── steps.ts
│   ├── scenario.ts
│   ├── runner.ts
│   ├── git.ts
│   ├── github.ts            # GitHub auth state
│   └── gitWorkspace.ts      # Git workspace operations
├── composables/             # Vue composables
│   ├── useApi.ts            # Electron API access
│   ├── useDragDrop.ts       # Drag and drop logic
│   ├── useFeatureTree.ts    # Tree state management
│   └── useThrottle.ts       # Function throttling
├── utils/                   # Utility functions
│   ├── stepPatternFormatter.ts  # Pattern formatting
│   └── tableUtils.ts            # Table operations
├── layouts/                 # Layout components
│   └── default.vue
├── assets/                  # Static assets
│   └── css/
├── types/                   # TypeScript definitions
└── app.vue                  # Root component
```

## Application Layout

The main page (`pages/index.vue`) uses a three-column layout when a workspace is loaded. When no workspace is selected, a welcome screen is shown with three options:

1. **Create New Workspace** — Initialize a new bddgen project with git
2. **Open Existing Workspace** — Select an existing directory
3. **Clone from GitHub** — Authenticate with GitHub and clone a repository

The header "Change Workspace" button opens a dropdown menu with "Open Local Workspace" and "Clone from GitHub" options.

**Three-column layout:**

```
┌─────────────────────────────────────────────────────────────────┐
│                         Header                                   │
│                    (Workspace Selector)                          │
├───────────────┬───────────────────────────┬─────────────────────┤
│               │                           │                      │
│  Feature      │   Scenario Builder        │   Tools Panel        │
│  List         │                           │                      │
│               │   - Scenario Name         │   - Step Selector    │
│  - Features   │   - Step Rows             │   - Validation       │
│  - Selection  │   - Given/When/Then       │   - Runner Controls  │
│               │   - Arguments             │   - Git Panel        │
│               │   - Reorder/Delete        │                      │
│               │                           │                      │
├───────────────┴───────────────────────────┴─────────────────────┤
│                        Status Bar                                │
│                     (Workspace Path)                             │
└─────────────────────────────────────────────────────────────────┘
```

---

## Components Reference

### ScenarioBuilder.vue

**Purpose:** Main scenario editing interface.

**Features:**

- Scenario name input field
- Step rows with keyword display (Given/When/Then/And/But)
- Argument input fields for each step (string, int, enum, table)
- DataTable display: editable `TableEditor` in edit mode, read-only table in read mode
- Step reordering via drag and drop
- Step deletion
- Inline validation issue display
- Error highlighting on invalid steps
- Scenario pagination for multi-scenario features
- Background steps section with drag-and-drop

**Props:**

| Prop       | Type                         | Default      | Description                   |
| ---------- | ---------------------------- | ------------ | ----------------------------- |
| `editMode` | `'scenario' \| 'background'` | `'scenario'` | Which section is being edited |
| `viewMode` | `'read' \| 'edit' \| 'run'`  | `'read'`     | Current view mode             |

**Events:**

| Event              | Description                                    |
| ------------------ | ---------------------------------------------- |
| `toggle-edit-mode` | Toggle between scenario and background editing |

**Store Dependencies:**

- `useScenarioStore` - scenario data and mutations
- `useRunnerStore` - test runner status and controls

---

### GherkinEditor.vue

**Purpose:** Raw Gherkin text editor kept in two-way sync with the visual builder
(issue #72). Toggled from the editor header ("Gherkin" button) and shown beside
`ScenarioBuilder` in a split layout.

**Behaviour:**

- **Builder → text:** watches `scenarioStore.toGherkin()` and refreshes the textarea
  whenever the model changes — but only while the textarea is **not** focused, so a
  builder edit never yanks the user's cursor mid-typing.
- **Text → model:** debounced (400 ms) edits are applied via
  `scenarioStore.applyGherkinText()`, which validates the text first and only commits
  when it is structurally valid. On blur it re-syncs to the normalised `toGherkin()`
  output.
- **Invalid text is safe:** parse errors are listed inline (with line numbers) and the
  builder model is left untouched — invalid Gherkin can never corrupt state.
- Round-trips backgrounds, tags, scenario outlines/examples and DataTables (all handled
  by the existing `parseGherkin`/`toGherkin`).

**Store Dependencies:**

- `useScenarioStore` - `toGherkin()`, `applyGherkinText()`
- `useStepsStore` - step definitions used to match typed steps back to catalog patterns

**Related util:** `app/utils/gherkinValidation.ts` (`validateGherkinText`) — structural
gate used by `applyGherkinText`.

---

### StepSelector.vue

**Purpose:** Displays available steps for adding to scenario.

**Features:**

- Categorized step display (Given/When/Then)
- Steps from bddgen export (includes generic steps from workspace)
- Clickable step items
- Search/filter functionality

**Store Dependencies:**

- `useStepsStore` - step definitions
- `useScenarioStore` - for adding steps

**Usage:**

```vue
<StepSelector />
<!-- Steps are displayed categorized by keyword -->
<!-- Clicking adds step to scenario -->
```

---

### ValidationPanel.vue

**Purpose:** Shows validation results and test runner controls.

**Features:**

- Validation status (success/errors/warnings)
- Issue list with severity indicators
- Test runner status display (idle/running/passed/failed/error)
- Test duration display
- Run buttons (Headless / UI mode)
- Stop button for running tests
- Clear logs button

**Status Colors:**

| Status  | Color |
| ------- | ----- |
| idle    | Gray  |
| running | Blue  |
| passed  | Green |
| failed  | Red   |
| error   | Red   |

**Store Dependencies:**

- `useScenarioStore` - validation results
- `useRunnerStore` - runner status and controls

---

### FeatureList.vue

**Purpose:** Lists and manages feature files in workspace.

**Features:**

- Hierarchical feature file display
- Selected feature highlighting
- Click to load feature into builder
- File path display

**Store Dependencies:**

- `useWorkspaceStore` - feature file list
- `useScenarioStore` - for loading selected feature

---

### GitPanel.vue

**Purpose:** Git operations interface. Adapts UI based on whether a remote is configured.

**Features:**

- Current branch display
- Modified/untracked file counts
- Status indicators (color-coded)
- Pull button (only shown when remote exists)
- Commit message input dialog
- Commit button (local-only) or Commit & Push button (with remote)
- Loading states for operations
- Connected GitHub user display (avatar, login, disconnect button)

**Store Dependencies:**

- `useGitStore` - git status and operations
- `useGithubStore` - GitHub connection state

---

### GithubConnect.vue

**Purpose:** Multi-step dialog for GitHub authentication and repository cloning.

**Steps:**

1. **Auth** — Two tabs:
   - **Personal Access Token** — Input field + validate button
   - **Device Flow** — Shows device code + verification URL for browser auth
2. **Select Repo** — Searchable list of user's GitHub repositories
3. **Clone** — Directory picker, branch input, progress bar

**Features:**

- All elements have `data-testid` attributes for E2E testing
- Clone progress display
- Error handling at each step
- Accessible from welcome screen and "Change Workspace" menu

**Store Dependencies:**

- `useGithubStore` - GitHub auth and repo listing
- `useGitWorkspaceStore` - clone operations
- `useWorkspaceStore` - directory selection

**Events:**

| Event            | Payload         | Description                    |
| ---------------- | --------------- | ------------------------------ |
| `cloned`         | `string` (path) | Emitted after successful clone |
| `update:visible` | `boolean`       | Dialog visibility              |

---

### FeatureTree.vue

**Purpose:** Hierarchical tree view of feature files with folder structure.

**Features:**

- Tree-based navigation of features and folders
- Expand/collapse folders
- Context menu for file operations
- Create new features and folders
- Rename and delete operations
- Visual selection state

**Store Dependencies:**

- `useWorkspaceStore` - feature file list
- `useScenarioStore` - for loading selected feature
- `useStepsStore` - for step matching on import

---

### BackgroundSection.vue

**Purpose:** Displays and edits Background steps that run before each scenario.

**Features:**

- Add/remove background steps
- Step reordering via drag and drop
- Inline argument editing
- Keyword display (Given/And)
- Collapse/expand functionality

**Store Dependencies:**

- `useScenarioStore` - background steps data

---

### StepRow.vue

**Purpose:** Individual step display with keyword, pattern, and arguments.

**Features:**

- Keyword badge (Given/When/Then/And/But)
- Pattern text with argument placeholders
- Inline argument input fields (string, int, float, word, any)
- Enum argument dropdown selectors
- DataTable argument badge (table editing handled by ScenarioBuilder)
- Delete and reorder controls
- Drag handle for reordering
- Validation error highlighting

**Props:**

| Prop           | Type           | Description              |
| -------------- | -------------- | ------------------------ |
| `step`         | `ScenarioStep` | The step data            |
| `index`        | `number`       | Step position            |
| `isBackground` | `boolean`      | If in background section |

**Events:**

| Event       | Payload                 | Description         |
| ----------- | ----------------------- | ------------------- |
| `update`    | `Partial<ScenarioStep>` | Step data changed   |
| `remove`    | -                       | Delete requested    |
| `move-up`   | -                       | Move up requested   |
| `move-down` | -                       | Move down requested |

---

### StepAddDialog.vue

**Purpose:** Dialog for adding steps with pattern selection.

**Features:**

- Step pattern search/filter
- Keyword category tabs
- Pattern preview with placeholders
- Argument pre-fill options

**Store Dependencies:**

- `useStepsStore` - available step definitions
- `useScenarioStore` - for adding steps

---

### ExamplesEditor.vue

**Purpose:** Edit Examples table for Scenario Outlines.

**Features:**

- Dynamic column management
- Add/remove columns and rows
- Inline cell editing
- Column header editing
- Auto-detect placeholders from steps

**Props:**

| Prop           | Type       | Description                    |
| -------------- | ---------- | ------------------------------ |
| `examples`     | `Examples` | The examples data              |
| `placeholders` | `string[]` | Detected `<placeholder>` names |

---

### TableEditor.vue

**Purpose:** Generic data table editor for step DataTable arguments.

**Features:**

- Dynamic column/row management
- Inline cell editing
- Column reordering
- CSV-like paste support

**Props:**

| Prop      | Type         | Description    |
| --------- | ------------ | -------------- |
| `columns` | `string[]`   | Column headers |
| `rows`    | `string[][]` | Table data     |

---

### TagsEditor.vue

**Purpose:** Edit tags for features and scenarios.

**Features:**

- Add/remove tags with @ prefix
- Tag suggestions from existing tags
- Keyboard navigation
- Inline editing

**Props:**

| Prop   | Type       | Description  |
| ------ | ---------- | ------------ |
| `tags` | `string[]` | Current tags |

---

### TreeNodeItem.vue

**Purpose:** Recursive tree node component for FeatureTree.

**Features:**

- Folder/file icon display
- Expand/collapse toggle
- Selection highlighting
- Context menu integration
- Drag and drop support

**Props:**

| Prop       | Type       | Description        |
| ---------- | ---------- | ------------------ |
| `node`     | `TreeNode` | The tree node data |
| `level`    | `number`   | Nesting depth      |
| `selected` | `boolean`  | Selection state    |

---

### NewScenarioDialog.vue

**Purpose:** Dialog for creating new scenarios.

**Features:**

- Scenario name input
- Template selection (empty, outline, etc.)
- Tag pre-fill option

---

## Pinia Stores Reference

### useWorkspaceStore

**Location:** `stores/workspace.ts`

**State:**

```typescript
{
  workspace: WorkspaceInfo | null;
  features: FeatureFile[];
  selectedFeature: FeatureFile | null;
  isLoading: boolean;
  error: string | null;
}
```

**Actions:**

| Action                   | Description                             |
| ------------------------ | --------------------------------------- |
| `loadWorkspace()`        | Fetch current workspace from IPC        |
| `selectWorkspace()`      | Open dialog, validate, persist          |
| `selectDirectory()`      | Open directory dialog, return path only |
| `setWorkspacePath(path)` | Set workspace by path, load features    |
| `loadFeatures()`         | Fetch feature list from workspace       |
| `selectFeature(feature)` | Set selected feature                    |
| `clearWorkspace()`       | Reset all state                         |

**Getters:**

| Getter         | Type    | Description              |
| -------------- | ------- | ------------------------ |
| `hasWorkspace` | boolean | Whether workspace is set |
| `featureCount` | number  | Number of feature files  |

---

### useStepsStore

**Location:** `stores/steps.ts`

**State:**

```typescript
{
  steps: StepDefinition[];
  decorators: DecoratorDefinition[];
  exportedAt: number | null;
  isLoading: boolean;
  error: string | null;
}
```

**Actions:**

| Action          | Description                      |
| --------------- | -------------------------------- |
| `exportSteps()` | Export steps from bddgen via IPC |
| `loadCached()`  | Load steps from cache            |
| `clearSteps()`  | Reset state                      |

**Getters:**

| Getter           | Type                     | Description              |
| ---------------- | ------------------------ | ------------------------ |
| `givenSteps`     | StepDefinition[]         | Filter by Given keyword  |
| `whenSteps`      | StepDefinition[]         | Filter by When keyword   |
| `thenSteps`      | StepDefinition[]         | Filter by Then keyword   |
| `allSteps`       | StepDefinition[]         | All steps from workspace |
| `stepsByKeyword` | (kw) => StepDefinition[] | Filter function          |

---

### useScenarioStore

**Location:** `stores/scenario.ts`

**State:**

```typescript
{
  featureName: string;                    // Feature title
  featureDescription: string;             // Feature description
  scenarios: Scenario[];                  // Array of scenarios
  activeScenarioIndex: number;            // Currently selected scenario
  background: ScenarioStep[];             // Background steps
  validation: ValidationResult | null;
  isDirty: boolean;
  currentFeaturePath: string | null;
}
```

**Scenario Structure:**

```typescript
interface Scenario {
  name: string
  tags: string[]
  steps: ScenarioStep[]
  examples?: Examples // For Scenario Outlines
}

interface Examples {
  columns: string[]
  rows: Record<string, string>[]
}
```

**Actions:**

| Action                                  | Description                                                                    |
| --------------------------------------- | ------------------------------------------------------------------------------ |
| `setFeatureName(name)`                  | Update feature name                                                            |
| `setFeatureDescription(desc)`           | Update feature description                                                     |
| `setScenarioName(name)`                 | Update active scenario name                                                    |
| `addScenario()`                         | Add new empty scenario                                                         |
| `removeScenario(index)`                 | Remove scenario at index                                                       |
| `setActiveScenario(index)`              | Switch active scenario                                                         |
| `addStep(keyword, pattern, args)`       | Add step with auto-generated ID                                                |
| `updateStep(stepId, updates)`           | Modify step properties                                                         |
| `updateStepArg(stepId, argName, value)` | Update single argument                                                         |
| `removeStep(stepId)`                    | Delete step                                                                    |
| `moveStep(fromIndex, toIndex)`          | Reorder steps                                                                  |
| `addBackgroundStep(step)`               | Add background step                                                            |
| `removeBackgroundStep(stepId)`          | Remove background step                                                         |
| `moveBackgroundStep(from, to)`          | Reorder background                                                             |
| `setExamples(examples)`                 | Set scenario outline examples                                                  |
| `addExampleRow(row)`                    | Add row to examples table                                                      |
| `removeExampleRow(index)`               | Remove example row                                                             |
| `validate()`                            | Call IPC validation                                                            |
| `save(featurePath)`                     | Convert to Gherkin and write                                                   |
| `loadFromFeature(path, stepDefs)`       | Parse Gherkin with step matching                                               |
| `toGherkin()`                           | Convert to Gherkin syntax                                                      |
| `parseGherkin(content, stepDefs)`       | Parse Gherkin content                                                          |
| `applyGherkinText(content, stepDefs)`   | Validate then parse raw text; returns errors instead of corrupting state (#72) |
| `clear()`                               | Reset all state                                                                |

**Getters:**

| Getter           | Type              | Description                       |
| ---------------- | ----------------- | --------------------------------- |
| `activeScenario` | Scenario          | Currently selected scenario       |
| `hasSteps`       | boolean           | Whether active scenario has steps |
| `hasBackground`  | boolean           | Whether background has steps      |
| `isValid`        | boolean           | Validation passed                 |
| `errors`         | ValidationIssue[] | Error-level issues                |
| `warnings`       | ValidationIssue[] | Warning-level issues              |
| `placeholders`   | string[]          | Detected `<placeholder>` names    |

**Step Pattern Matching:**
When parsing Gherkin, the store matches step text against step definitions:

- Supports Cucumber expressions: `{string}`, `{int}`, `{float}`, `{word}`, `{any}`
- Supports regex enum patterns: `(option1|option2|option3)`
- Supports DataTable patterns: `(Column1, Column2):` suffix
- Extracts argument values from matched text
- Falls back to simple pattern if no match found

**Gherkin Conversion:**
The store handles bidirectional conversion between the internal `Scenario` object and Gherkin text format:

- `toGherkin()` - Serialize scenario to `.feature` file content, including DataTable rows after steps with table args
- `parseGherkin()` - Parse `.feature` content into scenario object, including step DataTables (pipe-delimited rows below steps)
- Supports Background, Scenario, Scenario Outline, Examples, and DataTables

---

### useRunnerStore

**Location:** `stores/runner.ts`

**State:**

```typescript
{
  status: RunStatus;      // 'idle' | 'running' | 'passed' | 'failed' | 'error'
  lastResult: RunResult | null;
  logs: string[];
  isRunning: boolean;
}
```

**Actions:**

| Action                                     | Description            |
| ------------------------------------------ | ---------------------- |
| `runHeadless(featurePath?, scenarioName?)` | Execute headless tests |
| `runUI(featurePath?, scenarioName?)`       | Open Playwright UI     |
| `stop()`                                   | Stop running test      |
| `clearLogs()`                              | Reset state            |

---

### useGitStore

**Location:** `stores/git.ts`

**State:**

```typescript
{
  status: GitStatusResult | null
  isLoading: boolean
  isPulling: boolean
  isPushing: boolean
  error: string | null
  lastMessage: string | null
}
```

**Actions:**

| Action                | Description         |
| --------------------- | ------------------- |
| `refreshStatus()`     | Fetch git status    |
| `pull()`              | Execute git pull    |
| `commitPush(message)` | Stage, commit, push |

**Getters:**

| Getter       | Type    | Description              |
| ------------ | ------- | ------------------------ |
| `hasChanges` | boolean | Dirty or untracked files |
| `branchName` | string  | Current branch name      |

---

### useGithubStore

**Location:** `stores/github.ts`

**State:**

```typescript
{
  user: GithubUser | null
  isConnected: boolean
  isLoading: boolean
  error: string | null
  repos: GithubRepo[]
  token: string | null  // In-memory only (not persisted in store)
}
```

**Actions:**

| Action                       | Description                               |
| ---------------------------- | ----------------------------------------- |
| `connect(token)`             | Validate PAT, save token, fetch user info |
| `connectViaDeviceFlow()`     | Start device flow OAuth, return codes     |
| `pollDeviceFlow(deviceCode)` | Poll for device flow completion           |
| `disconnect()`               | Delete token, clear state                 |
| `loadRepos()`                | Fetch user's GitHub repositories          |
| `restoreSession()`           | Restore saved token on app startup        |

**Getters:**

| Getter        | Type    | Description                     |
| ------------- | ------- | ------------------------------- |
| `isConnected` | boolean | Whether GitHub is authenticated |

---

### useGitWorkspaceStore

**Location:** `stores/gitWorkspace.ts`

**State:**

```typescript
{
  metadata: WorkspaceMetadata | null
  isCloning: boolean
  isPulling: boolean
  isCommitting: boolean
  status: WorkspaceStatusResult | null
  error: string | null
}
```

**Actions:**

| Action                   | Description                       |
| ------------------------ | --------------------------------- |
| `cloneOrOpen(params)`    | Clone or open a GitHub repository |
| `pull()`                 | Pull latest changes from remote   |
| `refreshStatus()`        | Get workspace file status         |
| `commitAndPush(options)` | Stage, commit, and push changes   |
| `clear()`                | Reset all state                   |

---

## Composables

### useApi

**Location:** `composables/useApi.ts`

**Purpose:** Type-safe access to Electron API from renderer.

**Usage:**

```typescript
// Strict - throws if API unavailable
const api = useApi()
const workspace = await api.workspace.get()

// Safe - returns null if unavailable
const api = useApiSafe()
if (api) {
  const workspace = await api.workspace.get()
}
```

**Implementation:**

```typescript
export function useApi(): ElectronAPI {
  if (!window.api) {
    throw new Error('Electron API not available')
  }
  return window.api
}

export function useApiSafe(): ElectronAPI | null {
  return window.api ?? null
}
```

---

### useDragDrop

**Location:** `composables/useDragDrop.ts`

**Purpose:** Reusable drag and drop functionality for step reordering.

**Features:**

- Drag state management
- Drop zone detection
- Position calculation
- Animation support

**Usage:**

```typescript
const { isDragging, draggedItem, dropIndex, startDrag, endDrag, handleDragOver, handleDrop } =
  useDragDrop<ScenarioStep>()
```

**Return Values:**

| Value            | Type                     | Description               |
| ---------------- | ------------------------ | ------------------------- |
| `isDragging`     | `Ref<boolean>`           | Whether drag is active    |
| `draggedItem`    | `Ref<T \| null>`         | Current dragged item      |
| `dropIndex`      | `Ref<number>`            | Target drop position      |
| `startDrag`      | `(item, index) => void`  | Begin drag operation      |
| `endDrag`        | `() => void`             | End drag operation        |
| `handleDragOver` | `(event, index) => void` | Handle drag over event    |
| `handleDrop`     | `(callback) => void`     | Handle drop with callback |

---

### useFeatureTree

**Location:** `composables/useFeatureTree.ts`

**Purpose:** Manages feature tree state and operations.

**Features:**

- Tree node expansion state
- Selection management
- File/folder operations
- Path resolution

**Usage:**

```typescript
const {
  expandedNodes,
  selectedNode,
  toggleExpand,
  selectNode,
  createFeature,
  createFolder,
  renameNode,
  deleteNode,
} = useFeatureTree()
```

**Return Values:**

| Value           | Type                            | Description             |
| --------------- | ------------------------------- | ----------------------- |
| `expandedNodes` | `Ref<Set<string>>`              | Expanded node paths     |
| `selectedNode`  | `Ref<TreeNode \| null>`         | Currently selected node |
| `toggleExpand`  | `(path) => void`                | Toggle node expansion   |
| `selectNode`    | `(node) => void`                | Select a node           |
| `createFeature` | `(parentPath, name) => Promise` | Create new feature      |
| `createFolder`  | `(parentPath, name) => Promise` | Create new folder       |
| `renameNode`    | `(node, newName) => Promise`    | Rename file/folder      |
| `deleteNode`    | `(node) => Promise`             | Delete file/folder      |

---

### useThrottle

**Location:** `composables/useThrottle.ts`

**Purpose:** Throttle function execution for performance optimization.

**Features:**

- Configurable delay
- Leading/trailing edge options
- Cancel functionality

**Usage:**

```typescript
const throttledFn = useThrottle((value: string) => {
  // Expensive operation
  search(value)
}, 300)

// Call throttled function
throttledFn('search term')

// Cancel pending execution
throttledFn.cancel()
```

**Parameters:**

| Parameter          | Type       | Default  | Description              |
| ------------------ | ---------- | -------- | ------------------------ |
| `fn`               | `Function` | required | Function to throttle     |
| `delay`            | `number`   | `100`    | Throttle delay in ms     |
| `options.leading`  | `boolean`  | `true`   | Execute on leading edge  |
| `options.trailing` | `boolean`  | `true`   | Execute on trailing edge |

---

## Nuxt Configuration

Key settings in `nuxt.config.ts`:

```typescript
export default defineNuxtConfig({
  ssr: false, // Client-only (required for Electron)
  compatibilityDate: '2024-01-01',
  devtools: { enabled: true },

  modules: [
    '@primevue/nuxt-module', // UI components
    '@pinia/nuxt', // State management
  ],

  typescript: {
    strict: true,
    typeCheck: true,
  },

  primevue: {
    // PrimeVue configuration
  },
})
```

---

## Adding New Components

1. Create component in `app/components/`
2. Use PrimeVue components for UI consistency
3. Access stores via `useXxxStore()` composables
4. Access Electron API via `useApi()` composable
5. Follow naming convention: `PascalCase.vue`

## Adding New Stores

1. Create store in `app/stores/`
2. Define state, getters, and actions
3. Add types in `@suisui/shared` if needed
4. Use `useApi()` for IPC calls
5. Follow naming convention: `use{Name}Store`

## AI assistant (renderer)

**Store** — `app/stores/ai.ts` (`useAiStore`):

- State: `config`, `status`, per-provider `detection`, `streamingDraft`, `isStreaming`,
  `currentRequestId`, `error`.
- Getters: `isConfigured` (gates every AI entry point — FR-014), `isSelectable(type)`
  (detection-gating — FR-020).
- Actions: `loadConfig`/`saveConfig`/`setKey`/`clearKey`, `refreshStatus` (test
  connection), `detect`/`detectAll` (probe without persisting — FR-021),
  `generate(kind, input, context)` (streams; accumulates deltas; resolves with
  `{ text, finishReason, error }`), `cancel()`, and two higher-level helpers that
  assemble results in the renderer: `suggestStep()` (reconciles via
  `utils/aiMatch.ts`) and `autoFillArgs()` (parses via `utils/aiArgs.ts`).

**Entry points** (all rendered behind `aiStore.isConfigured`):

| Component                | Use case                                                                                                                                                |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AiSettingsDialog.vue`   | Provider selection (detection-gated), encrypted key entry, test connection.                                                                             |
| `AiGenerationDialog.vue` | US2 — NL → streamed Gherkin draft → validate (non-destructive snapshot/restore) → accept/regenerate/discard. Opened from the header "Generate with AI". |
| `StepAddDialog.vue`      | US3 — "Suggest step (AI)": reconciles an NL action to an existing step, or "no close match".                                                            |
| `ScenarioBuilder.vue`    | US4 — per-step "Auto-fill (AI)" ✨ button (edit mode) populates arg fields for review before commit.                                                    |
| `RunResultsPanel.vue`    | US5 — "Explain failure (AI)": streams a plain-language failure explanation.                                                                             |

Secrets never enter the renderer — the store only ever sees `hasApiKey: boolean`.

## Related Documentation

- [ARCHITECTURE.md](./ARCHITECTURE.md) - Overall architecture
- [IPC_TYPES.md](./IPC_TYPES.md) - IPC channels and types
- [DEVELOPMENT.md](./DEVELOPMENT.md) - Development workflow

## Step Catalog in the frontend (feature 006-step-catalog)

`useStepsStore` is catalog-first:

- `ensureStepsLoaded()` — load the cached catalog, else generate it, else fall
  back to the legacy exporter. Called on workspace load.
- `generateCatalog()` / `loadCatalogCached()` — populate `catalog` (rich
  `CatalogStep[]`) and mirror it into `steps` (adapted `StepDefinition[]`) via
  `catalogStepToStepDefinition`, so scenario/Gherkin behavior is unchanged.
- Getters: `catalogStepById`, `catalogCategories`, `catalogTags`,
  `catalogParameterTypes`, `catalogPrecisions`.

`StepSelector.vue` gains catalog filters (keyword, text, category, tag,
parameter type, precision) and shows per-step source `file:line`, a precision
marker, and diagnostics badges. Filtering logic is the pure
`app/utils/catalogFilters.ts` (`filterCatalogSteps`, `stepMaxSeverity`).
`ScenarioBuilder.vue` renders numeric inputs for `int`/`float` parameters
(enum → select, table → grid, string/unknown → text).

## Recorder (renderer, feature 007-native-recorder)

- **`useRecorderStore`** (`app/stores/recorder.ts`) — subscribes to the
  `recorder:*` event stream (unsubscribes on stop); holds `actions`, selection,
  `status`, `browserUrl`, `pendingAssertion`, and `suggestions`. Actions:
  start/stop/pause/resume, `ingestAction` (upsert by id — coalesced updates
  replace), reorder/remove/disable, `selectStepMatch`, `selectLocator` /
  `pickForRetarget` / `highlightLocator` (re-fills the target arg on change),
  `renameSecretRef`, assertion mode (`enterAssertMode`/`addAssertion`) +
  suggestion accept/reject, deterministic login **grouping**
  (`groupingProposal`/`applyGrouping`), gap **step-stub** handoff
  (`stubRequestFor`), and `insertAcceptedActionsIntoScenario` (via the
  `scenario` store's `addRecordedStep`). Grouping/stub logic is the pure
  `app/utils/recorderGrouping.ts`.
- **Components** (`app/components/recorder/`): `RecorderPanel` (dialog: controls
  - two-pane list/detail + assertion picker + grouping banner),
    `RecordedActionCard` (readable description, secret chip, per-action actions),
    `StepMatchSelector` (matched step + alternatives + Open implementation + gap
    stub), `LocatorCandidateSelector` (ranked candidates + reasons/warnings +
    highlight + pick), `AssertionPicker` (full-set assertions + suggestions).
    Entry point: a **Record** button in `ScenarioBuilder.vue` opening the panel
    for the current scenario.

## Auto-update (renderer, feature 008-auto-update)

- **`useUpdateStore`** (`stores/update.ts`) — mirrors the main-process `UpdateState`.
  `init()` pulls `getState()` + `getPreferences()` and subscribes to `onStateChanged`
  (returns an unsubscribe kept for `teardown()`). Getters: `phase`, `currentVersion`,
  `info`, `progress`, `error`, `capability`, `isChecking`/`isDownloading`/`isReady`,
  `updateAvailable`, `isNotifyOnly`, `justUpdatedFrom`, `statusLabel`. Actions:
  `check`, `download`, `quitAndInstall`, `setPreferences`.
- **`UpdateBanner.vue`** — mounted globally in `pages/index.vue`; self-contained
  (calls `store.init()` on mount / `teardown()` on unmount). Shows "Restart & update"
  only when an update is `downloaded` **and** no run/recording is active (reads
  `runner`/`recorder` stores) so it never interrupts in-progress work (FR-011).
- **`SettingsDialog.vue` → "Software Updates"** — current version, "Check for updates"
  with live status/progress, release notes, auto-check/auto-download toggles (persisted
  via `setPreferences`), a manual-download link for notify-only installs, and a one-time
  "what's new" line (`justUpdatedFrom`).

All updater logic is main-process only; the renderer only ever sees the serializable
`UpdateState` via `window.api.update`.

## Global search (renderer, feature 009-global-search)

- **`GlobalSearch.vue`** sits in the `<header>` of `pages/index.vue` and is rendered only
  when a workspace is open (otherwise a disabled hint explains why). It owns the
  Ctrl/Cmd+K `window` keydown listener, which **yields** when focus is in another
  text input or a modal dialog is open — an Electron `globalShortcut` could not express
  that, since it fires regardless of focus.
- **`useSearchStore`** (`stores/search.ts`) holds query, results, index status, active
  index, and the type filter. `setQuery` debounces at 120 ms; `runQuery` stamps a
  monotonic `requestSeq` and discards any response that is not the latest (FR-029).
  The counter lives in **state, not module scope** — module scope leaks between store
  instances and silently discards every response in tests.
- **Unsaved-edit overlay**: the main-process index reflects _saved_ content. When
  `scenarioStore.isDirty`, the store drops indexed rows for the open feature and
  re-derives them from live Pinia state using the same shared `matchText`. Exclusion
  happens **before** re-adding, or a renamed scenario appears under both names.
- **Highlighting** slices display text on `MatchRange` offsets; the component never
  re-runs matching.
- Results reset when the workspace changes, so results from a previous workspace are
  never selectable.
- Activation is emitted upward (`@activate`) and handled in `pages/index.vue`: open the
  feature, then select `scenarioIndex` for scenario results. A vanished target shows a
  non-fatal message instead of clearing the editor.

## Tag management (renderer, feature 010-tag-management)

- **`TagBrowser.vue`** is a master/detail view mounted as `activeView: 'tags'`: tag list
  with counts, sort (most-used ↔ A–Z) and filter on the left; the scenarios carrying the
  selected tag on the right, each labelled `direct` or `inherited`.
- Clicking a tag **always selects** rather than toggling — a toggle made re-clicking
  silently clear the detail pane.
- **`useTagsStore`** holds the index, selection, filter and sort. `previewBulk` computes
  FR-019's "how many scenarios in how many files" from the index the renderer already
  holds — no round-trip, and it cannot disagree with what is on screen.
- `conflictsWithUnsavedEditor` blocks a bulk write that would target the feature open with
  unsaved changes until the user explicitly acknowledges it; otherwise whichever saves last
  silently wins.
- The unsaved-edit overlay mirrors the search store: drop the open feature's indexed usages
  **before** re-deriving them from live Pinia state, or a tag just removed in the editor
  still shows.
- **`BulkTagDialog.vue`** validates the tag name live with the same shared rule the service
  enforces, shows the preview, and reports per-scenario outcomes (skipped/failed with
  reasons) afterwards.
- **`TagsEditor.vue`** (scenario/feature tags in the editor) suggests existing workspace
  tags via `AutoComplete` while still accepting a brand-new one — Enter commits typed text,
  clicking a suggestion commits that. Tags already applied are filtered out of the
  suggestions, and the same `isValidTagName` rule rejects unusable names before they reach
  the file.
- The tag index subscription is **refcounted** (`consumers` in store state): the browser and
  the editor's picker both use it, and whichever unmounts first must not tear down the
  other's subscription.

## Live run progress (feature 011-live-run-progress)

### Store state (`useRunnerStore`)

Each run scope carries a `live: LiveRunState` alongside the existing aggregate
`progress` counters. `live.available` stays `false` until the first progress event
arrives — when no reporter output appears, every consumer falls back to the counters
and the UI is exactly what it was before this feature.

`live.running` is a **set of testIds**, not a single value: a parallel run genuinely has
several scenarios in flight and their events interleave.

Key getters:

| Getter                      | Returns                                                    |
| --------------------------- | ---------------------------------------------------------- |
| `live`                      | raw `LiveRunState` for the displayed scope                 |
| `liveScenarios`             | executions ordered running-first, then by start time       |
| `liveFeatureScenarios`      | just the ones backed by a `.feature`                       |
| `liveOtherScenarios`        | just the plain Playwright specs (`specPath`, no feature)   |
| `liveFeatureGroups`         | those grouped by feature file, worst status per group      |
| `liveOtherSpecGroups`       | plain specs grouped by the file they live in               |
| `liveFailureCount`          | failed scenarios, for the failures-only filter             |
| `liveStatusByFeature`       | worst status per feature file, **across every scope**      |
| `statusForFeature(path)`    | one file's badge status, tolerant of both path namespaces  |
| `statusForFolder(path)`     | worst status beneath a folder                              |
| `liveStepsFor(path, title)` | merged display steps, or `null` when there is nothing live |
| `executionFor(path, title)` | one scenario's execution record                            |

### Grouping, so a large run stays readable

A real suite reports hundreds of scenarios and a flat list of them is unreadable.
`groupScenarios` buckets them by the file they came from, ordered **running → contains a
failure → the rest**, each chronologically. The panel opens a group only when it is
running or has a failure, so a green run of any size stays about one screen, and offers
a failures-only filter once anything has failed.

The list is bounded by the panel and scrolls inside it — not by a fixed height. The
panel is `overflow: hidden`, so an unbounded list would be **clipped** rather than
scrolled. `.live-group` carries `flex-shrink: 0` and that is load-bearing: `overflow:
hidden` cancels a flex item's automatic minimum size, so without it the column squashes
every group into a sliver to fit — the list never overflows and so never scrolls. In
that column only the list flexes; every sibling is pinned `flex-shrink: 0`.

The raw log is behind the `Show logs` toggle **during** a run as well as after it (it
takes the whole panel when shown); the one-line `run-current` readout stays, so there is
still a live signal without the wall of text.

### Badges in the feature tree

`liveStatusByFeature` rolls each file up to its worst status — one failing outline row
makes the file failed, because the badge answers "does this need me", not "did all of it
fail". It spans **every scope**, so quick-running one feature does not blank the badges
of the rest; where two runs disagree about a file, the later one wins.

`FeatureTree.vue` `provide`s a `runStatusFor(node)` lookup and `TreeNodeItem.vue`
injects it, keeping that component presentational like the rest of its state. A folder
shows the worst status beneath it, which is what makes a failure findable while the
folder is collapsed.

### The merge selector

`liveStepsFor` combines the **authored** step list with what actually executed.

The authored list is the spine, because the reporter emits nothing for steps that have
not run — including, per a real capture, every step after a failure. Rules:

- unreported step, scenario still running → `pending`
- unreported step, scenario finished → `skipped` (it never ran, and never will)
- title disagrees with the authored step at that index → the update is **dropped**

Authored steps come from the open editor when the feature is open (so unsaved edits are
respected) and otherwise from `features.read` + `parseFeatureSteps`. The cache is
cleared at the start of each run so edits between runs are picked up.

### Components

- **`ScenarioBuilder.vue`** — reflects live statuses on the scenario being executed
  (FR-012). Read-only: it never mutates scenario content (FR-023). Background steps are
  labelled as such in their accessible name (FR-005).
- **`RunResultsPanel.vue`** — lists every scenario the run has touched, grouped by file
  (see above); **all** running scenarios are highlighted, not just one. Expanding one
  shows its steps in place, without opening it in the editor (FR-011). The
  longest-running step is called out once it passes 5s, so a stall is attributable
  without reading the log. Plain Playwright specs get their own "Other specs" section,
  labelled with the file they are written in.
- **`TreeNodeItem.vue`** — renders the last-run badge for a file or folder, from the
  injected `runStatusFor`.

### The runner's filters combine

`matchedTests` applies **every** filter, not just the one whose tab is open.
`config.activeFilterTab` says which list is on screen and nothing else — narrowing to a
folder and then to a tag is the main reason to have two filters, and the exclusive-tab
model made it impossible.

- **Features ∪ folders.** Both answer "which files", so selecting a folder plus one
  extra feature adds that feature. Intersecting them would give nothing whenever the
  feature sits outside the folder, which is the normal case.
- **∩ tags ∩ name.** These narrow the scenarios _inside_ those files.
- An **empty** selection is no filter, not "nothing". The feature checkboxes used to
  render that as every box ticked, so clicking a ticked box read as "deselect one" but
  was really the first tick of an empty list — every other feature silently dropped out.
  The boxes now show the real selection, and the list header says what empty means.
- The feature list uses a **plain `<input type="checkbox">`**, not PrimeVue's `Checkbox`.
  That component keeps its own copy of the value and writes it back only through
  `update:modelValue`; driven from `@click` the two diverged, so the filter applied while
  the box stayed empty — and boxes it had ticked internally survived `Clear`. `checked`
  is now a pure function of the selection and cannot disagree with it. The E2E asserts
  the **rendered** state for exactly this reason.
- The count and the per-file label are **tests**, so a `Scenario Outline` counts once per
  example row (`ScenarioTestInfo.testCount`).

`runBatch` passes all of them together; Playwright ANDs spec-file arguments with
`--grep` (see `buildGrepPattern` in SERVICES.md).

Covered by `e2e/runner-filters.spec.ts` against a fixture with exact known numbers —
see `e2e/fixtures/workspaces/runner-filters/README.md`.

### Where the runner's chrome lives

One header row (`pages/index.vue`) carries everything about the run; the toolbar below
it (`RunConfigPanel`) is only about choosing what to run next.

| Control                 | Row     | Shown when                                  |
| ----------------------- | ------- | ------------------------------------------- |
| Back (one step)         | header  | always in the runner                        |
| Matched-test count      | header  | filters view (`!showResults && !singleRun`) |
| `Show/Hide logs`        | header  | the run produced a log                      |
| `Stop`                  | header  | a run is in flight                          |
| Execution mode          | toolbar | filters view only                           |
| `Run Headless`/`Run UI` | toolbar | not running, not a single-spec quick-run    |

**Back is one step**: results → filters → editor, labelled with where it goes. A
single-spec quick-run has no filters to return to, so its back arrow leaves the runner
directly. The old "Test Runner" title and the results panel's own back button are gone —
two back arrows on adjacent rows was the thing worth removing.

Base URL is **not** in the toolbar: it is a workspace setting, edited in Settings (which
also explains the Playwright-config default). Two fields for it only invited the two to
disagree.

`showLogs` is store state, not component state, because the toggle is in the header and
the log is in the results panel.

- **`StepRow.vue`** — accepts `liveStatus`/`liveDurationMs` for the same indicator.

Elapsed times come from the panel's **single** existing interval — one ticker for the
whole panel, never one per step (FR-014).

### Accessibility

Status is never conveyed by colour alone. `app/utils/runStatus.ts` maps each
`ExecutionStatus` to a distinct icon **and** a text label, used as both `aria-label` and
tooltip. Colour and the left border only reinforce it.

### Run progress never navigates

Nothing in the progress pipeline touches the editor's selected feature or scenario
(FR-013). This is covered by a regression test, not left as a convention.

### Removed

`ValidationPanel.vue` and the store's `runHeadless`/`runUI` actions were deleted. The
panel was never mounted, and `ScenarioBuilder`'s `run` view mode was unreachable —
`currentViewMode` in `pages/index.vue` is typed `'read' | 'edit'`. Rather than wire live
progress into a code path no user could reach, the path was removed (Constitution VI).
