/**
 * Serializable contract types for the human-readable pre-commit diff (issue #81).
 *
 * These cross IPC (main computes them from git blobs, the renderer draws them),
 * so they live in `@suisui/shared` as the single source of truth. The engine that
 * reads git — `isomorphic-git` — never reaches the renderer; only these plain
 * objects do.
 */

/** How a file changed relative to the last commit (HEAD). */
export type FileChangeType = 'added' | 'modified' | 'deleted' | 'renamed'

/** One line of a raw text diff — the non-feature / fallback view. */
export interface TextDiffLine {
  /** `added` = only in the new version, `removed` = only in the old, `context` = unchanged. */
  type: 'added' | 'removed' | 'context'
  text: string
}

/**
 * One line inside a scenario's body diff. A "line" is a step or one of its
 * attached argument lines (a data-table row, a doc-string delimiter, an
 * `Examples:` row) — kept as authored so the view reads like Gherkin.
 */
export interface StepDiffLine {
  type: 'added' | 'removed' | 'context'
  text: string
}

export type ScenarioChangeType = 'added' | 'removed' | 'modified' | 'unchanged'

/** Human-readable diff of one scenario within a `.feature` file. */
export interface ScenarioDiff {
  /** The scenario name (as authored, placeholders intact). */
  name: string
  changeType: ScenarioChangeType
  isOutline: boolean
  /** Tags newly present on this scenario (without the leading `@`). */
  addedTags: string[]
  /** Tags removed from this scenario (without the leading `@`). */
  removedTags: string[]
  /**
   * Body diff. For an added/removed scenario every line is added/removed; for a
   * modified one it is a line-level diff of the step block; empty for unchanged.
   */
  steps: StepDiffLine[]
}

/** Scenario-level diff of one `.feature` file. */
export interface FeatureDiff {
  nameBefore: string
  nameAfter: string
  nameChanged: boolean
  /** Feature-level tags added / removed (without the leading `@`). */
  addedTags: string[]
  removedTags: string[]
  /** Background step diff — empty when the background is absent or unchanged. */
  background: StepDiffLine[]
  scenarios: ScenarioDiff[]
}

/** Diff of one changed file in the working tree. */
export interface FileDiff {
  /** Current path — the new path for renames, the old path for deletions. */
  path: string
  /** Previous path when renamed; otherwise absent. */
  oldPath?: string
  changeType: FileChangeType
  /** True when this is a `.feature` file rendered with the scenario view. */
  isFeature: boolean
  /** Present for `.feature` files that yielded a meaningful scenario view. */
  feature?: FeatureDiff
  /** Raw line diff — the fallback for non-feature (or unparseable) files. */
  text?: TextDiffLine[]
  /** True when the file looks binary; both `feature` and `text` are then absent. */
  binary: boolean
}

export interface WorkspaceDiffResult {
  files: FileDiff[]
}
