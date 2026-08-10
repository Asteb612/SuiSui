import { describe, it, expect, beforeEach } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { useScenarioStore } from '../stores/scenario'

describe('scenarioStore.applyGherkinText', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('applies valid Gherkin into the model and marks dirty', () => {
    const store = useScenarioStore()
    const content = `Feature: Login

  Scenario: Successful login
    Given I am logged in`

    const result = store.applyGherkinText(content)

    expect(result.ok).toBe(true)
    expect(store.featureName).toBe('Login')
    expect(store.scenarios[0]?.name).toBe('Successful login')
    expect(store.isDirty).toBe(true)
  })

  it('rejects invalid Gherkin without corrupting existing state', () => {
    const store = useScenarioStore()
    // Seed a known-good model.
    store.applyGherkinText(`Feature: Original

  Scenario: Keep me
    Given I am logged in`)
    store.isDirty = false

    const result = store.applyGherkinText('Given orphan step with no feature')

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.errors.length).toBeGreaterThan(0)
    }
    // Model is untouched.
    expect(store.featureName).toBe('Original')
    expect(store.scenarios[0]?.name).toBe('Keep me')
    expect(store.isDirty).toBe(false)
  })

  it('preserves the active scenario index when possible', () => {
    const store = useScenarioStore()
    const content = `Feature: Multi

  Scenario: One
    Given I am logged in

  Scenario: Two
    Given I am logged in`

    store.applyGherkinText(content)
    store.setActiveScenario(1)

    // Re-apply (e.g. a live edit) — the user should stay on scenario Two.
    store.applyGherkinText(content)
    expect(store.activeScenarioIndex).toBe(1)
  })

  it('round-trips backgrounds, tags, outlines, examples and DataTables', () => {
    const store = useScenarioStore()
    const content = `@crm @projects
Feature: Round Trip

  Background:
    Given I am on the "home" page

  @smoke
  Scenario Outline: Verify role
    Given I am logged in as "<role>"
    Then I should see "Home"

    Examples:
      | role    |
      | manager |
      | seller  |

  Scenario: Fill form
    When I fill in the form with the following data:
      | Field | Value |
      | Name  | John  |`

    const applied = store.applyGherkinText(content)
    expect(applied.ok).toBe(true)

    // Feature-level
    expect(store.featureTags).toEqual(['crm', 'projects'])
    expect(store.background).toHaveLength(1)

    // Outline + examples
    const outline = store.scenarios.find((s) => s.name === 'Verify role')
    expect(outline?.tags).toEqual(['smoke'])
    expect(outline?.examples?.columns).toEqual(['role'])
    expect(outline?.examples?.rows).toHaveLength(2)

    // DataTable
    const formScenario = store.scenarios.find((s) => s.name === 'Fill form')
    const tableArg = formScenario?.steps[0]?.args.find((a) => a.type === 'table')
    expect(tableArg).toBeDefined()
    expect(tableArg?.tableColumns).toEqual(['Field', 'Value'])

    // The regenerated Gherkin still carries every construct.
    const regenerated = store.toGherkin()
    expect(regenerated).toContain('@crm @projects')
    expect(regenerated).toContain('Background:')
    expect(regenerated).toContain('Scenario Outline: Verify role')
    expect(regenerated).toContain('Examples:')
    expect(regenerated).toContain('| role')
    expect(regenerated).toContain('| Field | Value |')
  })
})
