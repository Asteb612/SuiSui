/**
 * Scope/context derivation for catalog steps (issue #96).
 *
 * Cucumber's own step-organization guidance recommends grouping steps by the
 * domain object / page they act on — not by keyword. This module derives a
 * stable {@link StepScope} for every step, deterministically and with no
 * project-code execution, from three sources in decreasing authority:
 *
 *   1. explicit    — `defineStep({ scope })`, or `category` as a fallback
 *   2. annotation  — a `scope:`/`page:`/`domain:` tag on the step
 *   3. inferred    — the step-definition file/folder path (zero dev effort)
 *
 * Everything here is pure: given the same inputs it returns the same scope, so
 * the result is cacheable alongside the rest of the catalog.
 */
import type { StepScope, StepScopeSource } from '@suisui/shared'

/** Annotation tag prefixes recognised as scope declarations, high→low. */
const ANNOTATION_KINDS = ['page', 'domain', 'scope', 'category'] as const
type AnnotationKind = (typeof ANNOTATION_KINDS)[number]

/**
 * Folder names that are structural containers, not domains — skipped when
 * inferring a scope from a nested path so `features/steps/checkout/pay.steps.ts`
 * resolves to "checkout", not "steps".
 */
const CONTAINER_DIRS = new Set([
  'steps',
  'step',
  'step-definitions',
  'step_definitions',
  'stepdefinitions',
  'support',
  'features',
  'feature',
  'src',
  'lib',
  'test',
  'tests',
  '__tests__',
  'e2e',
  'spec',
  'specs',
  'bdd',
  'app',
  'apps',
  'node_modules',
])

/**
 * File base names that carry no domain meaning on their own — a step in one of
 * these files falls back to the "General" bucket when no better source exists.
 */
const GENERIC_BASENAMES = new Set(['generic', 'common', 'shared', 'index', 'steps', 'main'])

/** Human-facing bucket for steps with no meaningful scope. */
export const GENERAL_SCOPE = 'General'

/** Strip file extension and common step-file suffixes from a base name. */
function cleanBaseName(fileName: string): string {
  return fileName
    .replace(/\.[cm]?[jt]sx?$/i, '') // .ts/.tsx/.js/.mts/.cts…
    .replace(/[.\-_]steps?$/i, '') // trailing ".steps" / "-step" / "_steps"
    .trim()
}

/** Split a POSIX-or-Windows relative path into non-empty segments. */
function pathSegments(relPath: string): string[] {
  return relPath.split(/[/\\]+/).filter(Boolean)
}

/**
 * Infer a scope name from a step-definition file's workspace-relative path.
 * Prefers the nearest meaningful (non-container) folder; otherwise the file's
 * cleaned base name; otherwise {@link GENERAL_SCOPE}. Never throws.
 */
export function inferScopeFromPath(relPath: string): string {
  if (!relPath) return GENERAL_SCOPE
  const segments = pathSegments(relPath)
  if (segments.length === 0) return GENERAL_SCOPE

  const fileName = segments[segments.length - 1]!
  const base = cleanBaseName(fileName)

  // A meaningful domain folder gives the coarsest, most navigable grouping
  // (e.g. steps/checkout/payment.steps.ts -> "checkout"), so it wins when the
  // layout is nested. A flat layout has only container folders and falls
  // through to the file base below.
  for (let i = segments.length - 2; i >= 0; i--) {
    const dir = segments[i]!
    if (!CONTAINER_DIRS.has(dir.toLowerCase())) return dir
  }

  // Flat layout: the file base is the domain concept (checkout.steps.ts ->
  // "checkout"). A generic/empty base lands in the General bucket.
  return base && !GENERIC_BASENAMES.has(base.toLowerCase()) ? base : GENERAL_SCOPE
}

/**
 * Extract a scope from a step's tags when one uses a recognised annotation
 * prefix (`page:`, `domain:`, `scope:`, `category:`). Prefix comparison is
 * case-insensitive; the returned value preserves the author's casing. Returns
 * the highest-authority match found, or undefined.
 */
export function scopeFromTags(
  tags: readonly string[] | undefined,
): { name: string; kind: AnnotationKind } | undefined {
  if (!tags || tags.length === 0) return undefined
  const found: Partial<Record<AnnotationKind, string>> = {}
  for (const raw of tags) {
    const tag = raw.replace(/^@/, '')
    const colon = tag.indexOf(':')
    if (colon <= 0) continue
    const prefix = tag.slice(0, colon).toLowerCase()
    const value = tag.slice(colon + 1).trim()
    if (!value) continue
    if ((ANNOTATION_KINDS as readonly string[]).includes(prefix) && !found[prefix as AnnotationKind]) {
      found[prefix as AnnotationKind] = value
    }
  }
  for (const kind of ANNOTATION_KINDS) {
    const name = found[kind]
    if (name) return { name, kind }
  }
  return undefined
}

export interface DeriveScopeInput {
  /** Workspace-relative source path of the step definition. */
  relPath: string
  /** Step tags (may carry `scope:`/`page:` annotations). */
  tags?: readonly string[]
  /** Explicit scope from `defineStep({ scope })`. */
  explicitScope?: string
  /** Author category from `defineStep({ category })`, used as a fallback. */
  category?: string
}

/**
 * Derive the definitive {@link StepScope} for a step. Precedence:
 * explicit `scope` → explicit `category` → annotation tag → inferred path.
 * The inferred path always yields a value, so a scope is always returned.
 */
export function deriveScope(input: DeriveScopeInput): StepScope {
  const explicit = input.explicitScope?.trim()
  if (explicit) return { name: explicit, source: 'explicit' }

  const category = input.category?.trim()
  if (category) return { name: category, source: 'explicit', kind: 'category' }

  const annotation = scopeFromTags(input.tags)
  if (annotation) {
    const scope: StepScope = { name: annotation.name, source: 'annotation' }
    if (annotation.kind !== 'scope') scope.kind = annotation.kind
    return scope
  }

  return { name: inferScopeFromPath(input.relPath), source: 'inferred', kind: 'source' }
}

export type { StepScopeSource }
