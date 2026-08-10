// Types
export * from './types/workspace'
export * from './types/feature'
export * from './types/step'
export * from './types/validation'
export * from './types/runner'
export * from './types/gitWorkspace'
export * from './types/gitDiff'
export * from './types/command'
export * from './types/settings'
export * from './types/variables'
export * from './types/node'
export * from './types/dependency'
export * from './types/ai'
export * from './types/step-catalog'
export * from './types/recorder'
export * from './types/update'
export * from './types/run-progress'
export * from './types/search'
export * from './types/tags'
export * from './recorder/locatorSelector'

// Catalog (backward-compat adapter added in US1)
export * from './catalog/adapter'

// Patterns
export * from './patterns/processor'
export type { PatternType, PatternSegment, FormattedPattern, ArgDescription } from '@suisui/step-regex'

// Search (feature 009)
export * from './search'

// Tags (feature 010)
export * from './tags'

// Git diff (issue #81 — human-readable pre-commit diff)
export * from './git'

// Live run progress (feature 011)
export * from './run-progress'

// Validation
export * from './validation/gitToken'

// IPC
export * from './ipc/channels'
export * from './ipc/api'
