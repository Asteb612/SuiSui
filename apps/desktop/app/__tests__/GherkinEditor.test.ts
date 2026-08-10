import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { setActivePinia, createPinia } from 'pinia'
import GherkinEditor from '../components/GherkinEditor.vue'
import { useScenarioStore } from '../stores/scenario'
import { useStepsStore } from '../stores/steps'
import { mockStepDefinitions } from './testUtils'

// A Textarea stub that forwards the native events GherkinEditor relies on.
const Textarea = {
  name: 'Textarea',
  template:
    '<textarea data-testid="textarea" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" @focus="$emit(\'focus\')" @blur="$emit(\'blur\')" />',
  props: ['modelValue'],
  emits: ['update:modelValue', 'focus', 'blur'],
}

function seedStore() {
  const store = useScenarioStore()
  store.parseGherkin(`Feature: Login

  Scenario: Successful login
    Given I am logged in`)
  store.isDirty = false
  return store
}

function mountEditor() {
  return mount(GherkinEditor, {
    global: {
      stubs: { Textarea },
    },
  })
}

describe('GherkinEditor', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    useStepsStore().steps = mockStepDefinitions
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('renders the current model as Gherkin text', () => {
    seedStore()
    const wrapper = mountEditor()
    const textarea = wrapper.get('[data-testid="gherkin-editor-textarea"]')
    expect((textarea.element as HTMLTextAreaElement).value).toContain('Feature: Login')
    expect((textarea.element as HTMLTextAreaElement).value).toContain('Scenario: Successful login')
  })

  it('reflects builder edits into the text when not focused', async () => {
    const store = seedStore()
    const wrapper = mountEditor()

    store.setFeatureName('Renamed Feature')
    await wrapper.vm.$nextTick()

    const textarea = wrapper.get('[data-testid="gherkin-editor-textarea"]')
    expect((textarea.element as HTMLTextAreaElement).value).toContain('Feature: Renamed Feature')
  })

  it('parses valid edits back into the model (text → builder)', async () => {
    const store = seedStore()
    const wrapper = mountEditor()
    const textarea = wrapper.get('[data-testid="gherkin-editor-textarea"]')

    await textarea.setValue(`Feature: Edited via text

  Scenario: New scenario
    Given I am logged in`)
    vi.advanceTimersByTime(400)
    await wrapper.vm.$nextTick()

    expect(store.featureName).toBe('Edited via text')
    expect(store.scenarios[0]?.name).toBe('New scenario')
  })

  it('shows a parse error and leaves the model untouched for invalid text', async () => {
    const store = seedStore()
    const wrapper = mountEditor()
    const textarea = wrapper.get('[data-testid="gherkin-editor-textarea"]')

    await textarea.setValue('Given orphan step with no feature at all')
    vi.advanceTimersByTime(400)
    await wrapper.vm.$nextTick()

    expect(wrapper.find('[data-testid="gherkin-editor-errors"]').exists()).toBe(true)
    // Model preserved.
    expect(store.featureName).toBe('Login')
    expect(store.scenarios[0]?.name).toBe('Successful login')
  })

  it('does not clobber the user text while they are typing (focused)', async () => {
    const store = seedStore()
    const wrapper = mountEditor()
    const textarea = wrapper.get('[data-testid="gherkin-editor-textarea"]')

    await textarea.trigger('focus')
    // A builder-side change arrives mid-typing; it must not overwrite the textarea.
    store.setFeatureName('Should Not Appear While Typing')
    await wrapper.vm.$nextTick()

    expect((textarea.element as HTMLTextAreaElement).value).not.toContain('Should Not Appear While Typing')
  })
})
