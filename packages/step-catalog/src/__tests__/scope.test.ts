import { describe, it, expect } from 'vitest'
import { deriveScope, inferScopeFromPath, scopeFromTags, GENERAL_SCOPE } from '../scope'
import { analyzeSource } from '../catalog'

describe('inferScopeFromPath', () => {
  it('uses the domain-named file base over its container folder', () => {
    expect(inferScopeFromPath('features/steps/checkout.steps.ts')).toBe('checkout')
    expect(inferScopeFromPath('features/steps/login.step.ts')).toBe('login')
  })

  it('prefers the nearest meaningful folder for nested layouts', () => {
    expect(inferScopeFromPath('features/steps/checkout/payment.steps.ts')).toBe('checkout')
    expect(inferScopeFromPath('e2e/steps/account/profile/index.ts')).toBe('profile')
  })

  it('skips structural container folders', () => {
    expect(inferScopeFromPath('src/steps/generic.steps.ts')).toBe(GENERAL_SCOPE)
    expect(inferScopeFromPath('tests/support/common.ts')).toBe(GENERAL_SCOPE)
  })

  it('handles windows separators and empty input', () => {
    expect(inferScopeFromPath('features\\steps\\checkout.steps.ts')).toBe('checkout')
    expect(inferScopeFromPath('')).toBe(GENERAL_SCOPE)
  })

  it('never throws on odd input', () => {
    expect(() => inferScopeFromPath('...')).not.toThrow()
    expect(() => inferScopeFromPath('/')).not.toThrow()
  })
})

describe('scopeFromTags', () => {
  it('reads page/domain/scope/category annotation tags', () => {
    expect(scopeFromTags(['scope:checkout'])).toEqual({ name: 'checkout', kind: 'scope' })
    expect(scopeFromTags(['@page:login'])).toEqual({ name: 'login', kind: 'page' })
    expect(scopeFromTags(['domain:billing'])).toEqual({ name: 'billing', kind: 'domain' })
  })

  it('prefers page over domain over scope over category', () => {
    expect(scopeFromTags(['category:c', 'scope:s', 'domain:d', 'page:p'])).toEqual({
      name: 'p',
      kind: 'page',
    })
  })

  it('preserves author casing but matches prefix case-insensitively', () => {
    expect(scopeFromTags(['Scope:Checkout'])).toEqual({ name: 'Checkout', kind: 'scope' })
  })

  it('ignores non-annotation and malformed tags', () => {
    expect(scopeFromTags(['smoke', 'wip', 'scope:'])).toBeUndefined()
    expect(scopeFromTags([])).toBeUndefined()
    expect(scopeFromTags(undefined)).toBeUndefined()
  })
})

describe('deriveScope precedence', () => {
  it('explicit scope beats everything', () => {
    expect(
      deriveScope({
        relPath: 'features/steps/checkout.steps.ts',
        tags: ['page:login'],
        explicitScope: 'Payments',
        category: 'Forms',
      }),
    ).toEqual({ name: 'Payments', source: 'explicit' })
  })

  it('category is used as an explicit fallback', () => {
    expect(
      deriveScope({ relPath: 'features/steps/checkout.steps.ts', category: 'Forms' }),
    ).toEqual({ name: 'Forms', source: 'explicit', kind: 'category' })
  })

  it('annotation tag beats inferred path', () => {
    expect(
      deriveScope({ relPath: 'features/steps/checkout.steps.ts', tags: ['page:login'] }),
    ).toEqual({ name: 'login', source: 'annotation', kind: 'page' })
  })

  it('falls back to the inferred path', () => {
    expect(deriveScope({ relPath: 'features/steps/checkout.steps.ts' })).toEqual({
      name: 'checkout',
      source: 'inferred',
      kind: 'source',
    })
  })
})

describe('scope on assembled catalog steps', () => {
  const PRELUDE =
    `import { step, str, defineStep } from '@suisui/step-regex'\n` +
    `import { test } from 'playwright-bdd'\n` +
    `import { createBdd } from 'playwright-bdd'\n` +
    `const { Given, When, Then } = createBdd(test)\n`

  it('infers scope from the file path out of the box', () => {
    const { steps } = analyzeSource({
      'features/steps/checkout.steps.ts': PRELUDE + `Given('I open the cart', async () => {})\n`,
    })
    expect(steps).toHaveLength(1)
    expect(steps[0]!.scope).toEqual({ name: 'checkout', source: 'inferred', kind: 'source' })
  })

  it('honors explicit defineStep scope', () => {
    const { steps } = analyzeSource({
      'features/steps/misc.steps.ts':
        PRELUDE +
        `Given(defineStep({ pattern: 'I sign in', scope: 'Auth' }), async () => {})\n`,
    })
    expect(steps).toHaveLength(1)
    expect(steps[0]!.scope).toEqual({ name: 'Auth', source: 'explicit' })
  })

  it('reads a scope annotation tag', () => {
    const { steps } = analyzeSource({
      'features/steps/misc.steps.ts':
        PRELUDE +
        `Given(defineStep({ pattern: 'I pay', tags: ['page:checkout'] }), async () => {})\n`,
    })
    expect(steps).toHaveLength(1)
    expect(steps[0]!.scope).toEqual({ name: 'checkout', source: 'annotation', kind: 'page' })
  })
})
