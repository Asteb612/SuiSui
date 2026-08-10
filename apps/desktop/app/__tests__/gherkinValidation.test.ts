import { describe, it, expect } from 'vitest'
import { validateGherkinText } from '../utils/gherkinValidation'

describe('validateGherkinText', () => {
  it('accepts a well-formed feature', () => {
    const content = `@smoke
Feature: Login

  As a user
  I want to log in

  Background:
    Given I am on the "login" page

  Scenario: Successful login
    When I fill "email" with "a@b.com"
    Then I should see "Dashboard"`

    expect(validateGherkinText(content)).toEqual([])
  })

  it('accepts a scenario outline with an examples table', () => {
    const content = `Feature: Roles

  Scenario Outline: Verify role
    Given I am logged in as "<role>"
    Then I should see "Home"

    Examples:
      | role    |
      | manager |
      | seller  |`

    expect(validateGherkinText(content)).toEqual([])
  })

  it('accepts a step DataTable', () => {
    const content = `Feature: Forms

  Scenario: Fill form
    When I fill in the form with the following data:
      | Field | Value |
      | Name  | John  |`

    expect(validateGherkinText(content)).toEqual([])
  })

  it('flags empty content', () => {
    const errors = validateGherkinText('   ')
    expect(errors).toHaveLength(1)
    expect(errors[0]?.message).toMatch(/empty/i)
  })

  it('flags a missing Feature declaration', () => {
    const content = `Scenario: Orphan
    Given I am logged in`

    const errors = validateGherkinText(content)
    expect(errors.some((e) => /Missing "Feature:"/.test(e.message))).toBe(true)
  })

  it('flags a step before any scenario or background', () => {
    const content = `Feature: Broken

    Given I am logged in`

    const errors = validateGherkinText(content)
    expect(errors.some((e) => /before any Scenario or Background/.test(e.message))).toBe(true)
  })

  it('flags a table row not attached to a step or examples', () => {
    const content = `Feature: Broken

  Scenario: X
    | a | b |`

    const errors = validateGherkinText(content)
    expect(errors.some((e) => /not attached/.test(e.message))).toBe(true)
  })

  it('flags a malformed table row missing the closing pipe', () => {
    const content = `Feature: Broken

  Scenario: X
    When I fill in the form with the following data:
      | Field | Value
      | Name  | John  |`

    const errors = validateGherkinText(content)
    expect(errors.some((e) => /missing closing/.test(e.message))).toBe(true)
  })

  it('flags an unrecognised line inside a scenario (e.g. a mistyped keyword)', () => {
    const content = `Feature: Broken

  Scenario: X
    Give I am logged in`

    const errors = validateGherkinText(content)
    expect(errors.some((e) => /Unrecognised line/.test(e.message))).toBe(true)
  })

  it('reports a 1-based line number for line-specific errors', () => {
    const content = `Feature: Broken

  Scenario: X
    Give I am logged in`

    const errors = validateGherkinText(content)
    const unrecognised = errors.find((e) => /Unrecognised line/.test(e.message))
    expect(unrecognised?.line).toBe(4)
  })

  it('ignores comments and blank lines', () => {
    const content = `# top comment
Feature: With comments

  # a comment
  Scenario: X
    Given I am logged in`

    expect(validateGherkinText(content)).toEqual([])
  })
})
