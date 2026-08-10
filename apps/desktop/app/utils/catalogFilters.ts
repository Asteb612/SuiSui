/**
 * Pure filtering + severity helpers for the step catalog UI (feature
 * 006-step-catalog, US3). Kept framework-free so it can be unit-tested without
 * mounting a component.
 */
import type { CatalogStep, DiagnosticSeverity } from '@suisui/shared'

export interface CatalogFilter {
  keyword?: string
  text?: string
  category?: string
  tag?: string
  parameterType?: string
  precision?: string
  scope?: string
}

/** Fallback bucket label for a step whose scope could not be derived. */
export const UNSCOPED_LABEL = 'General'

/** The scope group name for a step (issue #96), falling back to General. */
export function stepScopeName(step: CatalogStep): string {
  return step.scope?.name ?? UNSCOPED_LABEL
}

/** Filter catalog steps by keyword, free text, category, tag, type, precision. */
export function filterCatalogSteps(steps: CatalogStep[], filter: CatalogFilter): CatalogStep[] {
  const text = filter.text?.toLowerCase().trim()
  return steps.filter((step) => {
    if (filter.keyword && step.keyword !== filter.keyword) return false
    if (text && !step.pattern.source.toLowerCase().includes(text)) return false
    if (filter.category && step.category !== filter.category) return false
    if (filter.tag && !step.tags.includes(filter.tag)) return false
    if (filter.parameterType && !step.parameters.some((p) => p.type === filter.parameterType)) {
      return false
    }
    if (filter.precision && step.precision !== filter.precision) return false
    if (filter.scope && stepScopeName(step) !== filter.scope) return false
    return true
  })
}

/** A named group of steps sharing one scope (issue #96). */
export interface ScopeGroup {
  scope: string
  steps: CatalogStep[]
}

/**
 * Group steps by their scope name (issue #96). Groups are sorted alphabetically
 * with the General bucket last; steps keep their incoming order within a group.
 * When `context` is given, the group matching it is surfaced first so the
 * steps applicable to the current page/section lead the list.
 */
export function groupStepsByScope(steps: CatalogStep[], context?: string): ScopeGroup[] {
  const groups = new Map<string, CatalogStep[]>()
  for (const step of steps) {
    const name = stepScopeName(step)
    const bucket = groups.get(name)
    if (bucket) bucket.push(step)
    else groups.set(name, [step])
  }

  const ctx = context?.trim()
  return [...groups.entries()]
    .map(([scope, groupSteps]) => ({ scope, steps: groupSteps }))
    .sort((a, b) => {
      if (ctx) {
        if (a.scope === ctx && b.scope !== ctx) return -1
        if (b.scope === ctx && a.scope !== ctx) return 1
      }
      const aGeneral = a.scope === UNSCOPED_LABEL
      const bGeneral = b.scope === UNSCOPED_LABEL
      if (aGeneral !== bGeneral) return aGeneral ? 1 : -1
      return a.scope.localeCompare(b.scope)
    })
}

/**
 * Context-aware ordering (issue #96, US(b)): return the steps with those whose
 * scope matches the current context first, preserving relative order within
 * each partition. Non-mutating. With no context, the input order is kept.
 */
export function orderByContext(steps: CatalogStep[], context?: string): CatalogStep[] {
  const ctx = context?.trim()
  if (!ctx) return [...steps]
  const applicable: CatalogStep[] = []
  const rest: CatalogStep[] = []
  for (const step of steps) {
    if (stepScopeName(step) === ctx) applicable.push(step)
    else rest.push(step)
  }
  return [...applicable, ...rest]
}

const SEVERITY_RANK: Record<DiagnosticSeverity, number> = { info: 0, warning: 1, error: 2 }

/** Highest diagnostic severity on a step, or null when it has none. */
export function stepMaxSeverity(step: CatalogStep): DiagnosticSeverity | null {
  let max: DiagnosticSeverity | null = null
  for (const d of step.diagnostics) {
    if (max === null || SEVERITY_RANK[d.severity] > SEVERITY_RANK[max]) max = d.severity
  }
  return max
}

/** A short "file:line" source label for display. */
export function stepSourceLabel(step: CatalogStep): string {
  return `${step.source.file}:${step.source.line}`
}
