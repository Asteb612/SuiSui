<script setup lang="ts">
import { ref, computed, watch, onBeforeUnmount } from 'vue'
import { useScenarioStore } from '~/stores/scenario'
import { useStepsStore } from '~/stores/steps'
import type { GherkinParseError } from '~/utils/gherkinValidation'

/**
 * Raw Gherkin editor that stays in sync with the visual scenario builder (issue #72).
 *
 * - Builder → text: whenever the scenario model changes, the textarea is refreshed
 *   from `toGherkin()` — unless the user is actively typing here, so their cursor is
 *   never yanked out from under them.
 * - Text → model: edits are parsed back via `applyGherkinText()`, which validates
 *   first and leaves the model untouched (surfacing errors) when the text is invalid.
 */

const scenarioStore = useScenarioStore()
const stepsStore = useStepsStore()

const localText = ref(scenarioStore.toGherkin())
const parseErrors = ref<GherkinParseError[]>([])
const isFocused = ref(false)

const hasErrors = computed(() => parseErrors.value.length > 0)

// The canonical Gherkin derived from the current model. Reading the model's reactive
// fields inside toGherkin() makes this recompute on any builder edit.
const canonicalGherkin = computed(() => scenarioStore.toGherkin())

// Builder → text. Skip while the user is typing here so we don't clobber their edits;
// the blur handler re-syncs to the canonical (normalised) form afterwards.
watch(canonicalGherkin, (next) => {
  if (!isFocused.value && next !== localText.value) {
    localText.value = next
    parseErrors.value = []
  }
})

let debounceTimer: ReturnType<typeof setTimeout> | null = null

function apply(): void {
  const result = scenarioStore.applyGherkinText(localText.value, stepsStore.steps)
  parseErrors.value = result.ok ? [] : result.errors
}

function onInput(value: string): void {
  localText.value = value
  if (debounceTimer) clearTimeout(debounceTimer)
  debounceTimer = setTimeout(apply, 400)
}

function onFocus(): void {
  isFocused.value = true
}

function onBlur(): void {
  isFocused.value = false
  if (debounceTimer) {
    clearTimeout(debounceTimer)
    debounceTimer = null
  }
  const result = scenarioStore.applyGherkinText(localText.value, stepsStore.steps)
  if (result.ok) {
    parseErrors.value = []
    // Re-sync to the normalised output so the text reflects the committed model.
    localText.value = scenarioStore.toGherkin()
  } else {
    parseErrors.value = result.errors
  }
}

onBeforeUnmount(() => {
  if (debounceTimer) clearTimeout(debounceTimer)
})
</script>

<template>
  <div
    class="gherkin-editor"
    data-testid="gherkin-editor"
  >
    <div class="gherkin-editor-header">
      <div class="gherkin-editor-title">
        <i class="pi pi-code" />
        <span>Gherkin</span>
      </div>
      <span
        v-if="hasErrors"
        class="gherkin-editor-status error"
        data-testid="gherkin-editor-status-error"
      >
        <i class="pi pi-exclamation-circle" />
        {{ parseErrors.length }} error{{ parseErrors.length > 1 ? 's' : '' }}
      </span>
      <span
        v-else
        class="gherkin-editor-status ok"
        data-testid="gherkin-editor-status-ok"
      >
        <i class="pi pi-check-circle" />
        Synced
      </span>
    </div>

    <Textarea
      :model-value="localText"
      class="gherkin-editor-textarea"
      :class="{ 'has-error': hasErrors }"
      spellcheck="false"
      autocomplete="off"
      autocapitalize="off"
      data-testid="gherkin-editor-textarea"
      placeholder="Feature: ..."
      @update:model-value="onInput($event as string)"
      @focus="onFocus"
      @blur="onBlur"
    />

    <div
      v-if="hasErrors"
      class="gherkin-editor-errors"
      data-testid="gherkin-editor-errors"
    >
      <p class="gherkin-editor-errors-hint">
        Fix these to update the builder — your visual scenario is unchanged in the meantime:
      </p>
      <ul>
        <li
          v-for="(err, index) in parseErrors"
          :key="index"
        >
          <span
            v-if="err.line > 0"
            class="gherkin-error-line"
          >Line {{ err.line }}:</span>
          {{ err.message }}
        </li>
      </ul>
    </div>
  </div>
</template>

<style scoped>
.gherkin-editor {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-width: 320px;
  background: var(--surface-ground);
}

.gherkin-editor-header {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.75rem 1rem;
  border-bottom: 1px solid var(--surface-border);
  flex-shrink: 0;
}

.gherkin-editor-title {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.75rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--text-color-secondary);
}

.gherkin-editor-status {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.75rem;
  padding: 0.15rem 0.5rem;
  border-radius: 4px;
}

.gherkin-editor-status.ok {
  color: #10b981;
  background: rgba(16, 185, 129, 0.1);
}

.gherkin-editor-status.error {
  color: #dc3545;
  background: rgba(220, 53, 69, 0.1);
}

.gherkin-editor-textarea {
  flex: 1;
  min-height: 0;
  width: 100%;
  resize: none;
  border: none;
  border-radius: 0;
  background: var(--surface-ground);
  color: var(--text-color);
  font-family: 'Monaco', 'Menlo', 'Ubuntu Mono', monospace;
  font-size: 0.8125rem;
  line-height: 1.6;
  padding: 1rem;
  white-space: pre;
  overflow: auto;
  tab-size: 2;
}

.gherkin-editor-textarea:focus {
  outline: none;
  box-shadow: none;
}

.gherkin-editor-textarea.has-error {
  box-shadow: inset 3px 0 0 #dc3545;
}

.gherkin-editor-errors {
  flex-shrink: 0;
  max-height: 30%;
  overflow-y: auto;
  padding: 0.75rem 1rem;
  border-top: 1px solid var(--surface-border);
  background: rgba(220, 53, 69, 0.05);
}

.gherkin-editor-errors-hint {
  margin: 0 0 0.5rem;
  font-size: 0.75rem;
  color: var(--text-color-secondary);
}

.gherkin-editor-errors ul {
  margin: 0;
  padding-left: 1.25rem;
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.gherkin-editor-errors li {
  font-size: 0.8125rem;
  color: #dc3545;
  line-height: 1.4;
}

.gherkin-error-line {
  font-weight: 600;
  font-family: monospace;
  margin-right: 0.25rem;
}
</style>
