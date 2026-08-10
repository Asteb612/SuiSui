import { describe, it, expect } from 'vitest'
import {
  filterCatalogSteps,
  groupStepsByScope,
  orderByContext,
  stepScopeName,
  UNSCOPED_LABEL,
} from '../utils/catalogFilters'
import type { CatalogStep, StepScope } from '@suisui/shared'

function step(id: string, scope?: StepScope, overrides: Partial<CatalogStep> = {}): CatalogStep {
  return {
    id,
    keyword: 'Given',
    pattern: { kind: 'plain-string', source: `step ${id}` },
    tags: [],
    parameters: [],
    fixtures: [],
    source: { file: 'a.steps.ts', line: 1, column: 1 },
    origin: 'pattern',
    precision: 'inferred',
    diagnostics: [],
    ...(scope ? { scope } : {}),
    ...overrides,
  }
}

const CHECKOUT = { name: 'checkout', source: 'inferred', kind: 'source' } as const
const LOGIN = { name: 'login', source: 'annotation', kind: 'page' } as const

const CATALOG: CatalogStep[] = [
  step('a', CHECKOUT),
  step('b', LOGIN),
  step('c', CHECKOUT),
  step('d'), // no scope -> General
]

describe('stepScopeName', () => {
  it('returns the scope name', () => {
    expect(stepScopeName(step('a', CHECKOUT))).toBe('checkout')
  })
  it('falls back to General when absent', () => {
    expect(stepScopeName(step('d'))).toBe(UNSCOPED_LABEL)
  })
})

describe('filterCatalogSteps by scope', () => {
  it('keeps only steps in the given scope', () => {
    expect(filterCatalogSteps(CATALOG, { scope: 'checkout' }).map((s) => s.id)).toEqual(['a', 'c'])
  })
  it('matches the General bucket for unscoped steps', () => {
    expect(filterCatalogSteps(CATALOG, { scope: UNSCOPED_LABEL }).map((s) => s.id)).toEqual(['d'])
  })
})

describe('groupStepsByScope', () => {
  it('groups steps and sorts alphabetically with General last', () => {
    const groups = groupStepsByScope(CATALOG)
    expect(groups.map((g) => g.scope)).toEqual(['checkout', 'login', UNSCOPED_LABEL])
    expect(groups[0]!.steps.map((s) => s.id)).toEqual(['a', 'c'])
  })

  it('surfaces the context group first when given', () => {
    const groups = groupStepsByScope(CATALOG, 'login')
    expect(groups[0]!.scope).toBe('login')
  })

  it('preserves step order within a group', () => {
    const groups = groupStepsByScope(CATALOG)
    expect(groups.find((g) => g.scope === 'checkout')!.steps.map((s) => s.id)).toEqual(['a', 'c'])
  })
})

describe('orderByContext', () => {
  it('surfaces applicable steps first, preserving relative order', () => {
    expect(orderByContext(CATALOG, 'checkout').map((s) => s.id)).toEqual(['a', 'c', 'b', 'd'])
  })
  it('is a no-op without a context', () => {
    expect(orderByContext(CATALOG).map((s) => s.id)).toEqual(['a', 'b', 'c', 'd'])
  })
  it('does not mutate its input', () => {
    const input = [...CATALOG]
    orderByContext(input, 'login')
    expect(input.map((s) => s.id)).toEqual(['a', 'b', 'c', 'd'])
  })
})
