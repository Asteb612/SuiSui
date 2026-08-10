/**
 * Serializable contract for the native step catalog (feature 006-step-catalog).
 *
 * These types are the single source of truth for the catalog data that crosses
 * the IPC boundary from the main-process engine (`@suisui/step-catalog`) to the
 * renderer. They MUST stay JSON-serializable and versioned. Engine-internal
 * types (analyzer IR, cache envelope) live in `@suisui/step-catalog` and never
 * cross IPC.
 */

/** Catalog keyword subset. Scenario-level `StepKeyword` additionally has And/But. */
export type CatalogStepKeyword = 'Given' | 'When' | 'Then'

export type StepPatternKind =
  | 'cucumber' // {string}, {int}, {string:name}, ...
  | 'regexp' // /^.../flags
  | 'plain-string' // no captures
  | 'suisui-template' // built from step`` / defineStep
  | 'dynamic' // depends on a runtime value
  | 'unknown'

export type MetadataOrigin =
  | 'suisui' // explicit defineStep metadata (most authoritative)
  | 'typescript' // callback types / TypeChecker
  | 'pattern' // inferred from the pattern string
  | 'runtime' // runtime registry fallback (deferred)

export type MetadataPrecision = 'exact' | 'inferred' | 'partial' | 'unknown'

export type ParameterType =
  | 'string'
  | 'int'
  | 'float'
  | 'word'
  | 'any'
  | 'boolean'
  | 'enum'
  | 'table'
  | 'doc-string'
  | 'custom'
  | 'unknown'

export type DiagnosticSeverity = 'info' | 'warning' | 'error'

export type DiagnosticCode =
  | 'DYNAMIC_STEP_PATTERN'
  | 'UNRESOLVED_IDENTIFIER'
  | 'UNSUPPORTED_PATTERN_EXPRESSION'
  | 'UNSUPPORTED_REGEX_GROUP'
  | 'PARAMETER_COUNT_MISMATCH'
  | 'PARAMETER_TYPE_CONFLICT'
  | 'DUPLICATE_STEP_PATTERN'
  | 'AMBIGUOUS_STEP_PATTERN'
  | 'MISSING_CALLBACK'
  | 'UNRESOLVED_STEP_KEYWORD'
  | 'INVALID_DEFINE_STEP_METADATA'
  | 'FILE_PARSE_ERROR'

/** Workspace-relative (POSIX), 1-based line/column. */
export interface StepSourceLocation {
  file: string
  line: number
  column: number
}

export interface CatalogDiagnostic {
  code: DiagnosticCode
  severity: DiagnosticSeverity
  message: string
  location?: StepSourceLocation
}

export interface CatalogParameter {
  index: number
  name: string
  type: ParameterType
  required: boolean
  enumValues?: string[]
  tableColumns?: string[]
  label?: string
  description?: string
  example?: string
  defaultValue?: string
  origin: MetadataOrigin
  precision: MetadataPrecision
  /** Raw TS type text when known, e.g. "'admin' | 'user'". */
  sourceType?: string
}

export interface CatalogStepPattern {
  kind: StepPatternKind
  source: string
  /** Present iff kind === 'regexp'. */
  flags?: string
}

/**
 * How a step's {@link StepScope} was determined, in decreasing authority.
 * `explicit` — author set it via `defineStep({ scope })` (or `category`);
 * `annotation` — a `scope:`/`page:`/`domain:` tag; `inferred` — derived from
 * the step-definition file/folder path out of the box (issue #96).
 */
export type StepScopeSource = 'explicit' | 'annotation' | 'inferred'

/**
 * Scope/context grouping for a step (issue #96): the domain object, page, or
 * source the step belongs to. This is the axis Cucumber's own guidance
 * recommends for finding steps — more useful than keyword alone. `name` is a
 * stable grouping key; `kind` labels the annotation family when known.
 */
export interface StepScope {
  /** Stable group key/label, e.g. "checkout", "login". */
  name: string
  /** Where the scope was determined from. */
  source: StepScopeSource
  /** Annotation family when known: page/domain/category/source. */
  kind?: 'page' | 'domain' | 'category' | 'source'
}

export interface CatalogStep {
  id: string
  keyword: CatalogStepKeyword
  pattern: CatalogStepPattern
  title?: string
  description?: string
  category?: string
  /**
   * Scope/context group for this step (issue #96). Always populated by the
   * engine — inferred from the file path at minimum — so the catalog can be
   * grouped by domain/page/source, not just keyword. Optional in the contract
   * for backward compatibility with pre-scope catalogs.
   */
  scope?: StepScope
  tags: string[]
  parameters: CatalogParameter[]
  fixtures: string[]
  source: StepSourceLocation
  origin: MetadataOrigin
  precision: MetadataPrecision
  diagnostics: CatalogDiagnostic[]
}

export interface StepCatalogResult {
  schemaVersion: 1
  steps: CatalogStep[]
  diagnostics: CatalogDiagnostic[]
  generatedAt: string
  workspacePath: string
  configPath?: string
  analyzedFiles: number
  durationMs: number
}

/** Options accepted by the generate IPC channel. Validated in the handler. */
export interface GenerateCatalogOptions {
  /** Bypass the on-disk cache and force a full re-analysis. */
  force?: boolean
  /** Extra workspace-relative globs to include (validated). */
  include?: string[]
  /** Extra workspace-relative ignore globs (validated). */
  exclude?: string[]
}

/** Current catalog schema version. Bump on breaking changes; invalidates caches. */
export const STEP_CATALOG_SCHEMA_VERSION = 1 as const
