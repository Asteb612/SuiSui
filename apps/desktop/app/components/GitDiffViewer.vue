<script setup lang="ts">
import { computed } from 'vue'
import type { FileDiff, ScenarioDiff } from '@suisui/shared'

const props = defineProps<{
  files: FileDiff[]
  loading?: boolean
}>()

const hasFiles = computed(() => props.files.length > 0)

function changeLabel(type: FileDiff['changeType']): string {
  switch (type) {
    case 'added':
      return 'New'
    case 'deleted':
      return 'Deleted'
    case 'renamed':
      return 'Renamed'
    default:
      return 'Modified'
  }
}

function scenarioLabel(type: ScenarioDiff['changeType']): string {
  switch (type) {
    case 'added':
      return 'Added'
    case 'removed':
      return 'Removed'
    case 'modified':
      return 'Modified'
    default:
      return 'Unchanged'
  }
}

/** Only scenarios that actually changed are worth showing in the review. */
function changedScenarios(file: FileDiff): ScenarioDiff[] {
  if (!file.feature) return []
  return file.feature.scenarios.filter((s) => s.changeType !== 'unchanged')
}

function unchangedCount(file: FileDiff): number {
  if (!file.feature) return 0
  return file.feature.scenarios.filter((s) => s.changeType === 'unchanged').length
}

function backgroundChanged(file: FileDiff): boolean {
  return Boolean(file.feature?.background.some((l) => l.type !== 'context'))
}
</script>

<template>
  <div
    class="git-diff-viewer"
    data-testid="git-diff-viewer"
  >
    <div
      v-if="loading"
      class="diff-empty"
    >
      <i class="pi pi-spin pi-spinner" />
      <span>Computing changes…</span>
    </div>

    <div
      v-else-if="!hasFiles"
      class="diff-empty"
      data-testid="git-diff-empty"
    >
      <i class="pi pi-check-circle" />
      <span>No changes to review.</span>
    </div>

    <template v-else>
      <section
        v-for="file in files"
        :key="file.path"
        class="diff-file"
        data-testid="git-diff-file"
      >
        <header class="diff-file-header">
          <span
            class="change-badge"
            :class="`change-${file.changeType}`"
          >{{ changeLabel(file.changeType) }}</span>
          <span class="diff-file-path">
            <template v-if="file.oldPath">
              <span class="old-path">{{ file.oldPath }}</span>
              <i class="pi pi-arrow-right path-arrow" />
            </template>
            {{ file.path }}
          </span>
        </header>

        <!-- Binary -->
        <div
          v-if="file.binary"
          class="diff-note"
        >
          Binary file — contents not shown.
        </div>

        <!-- Feature (scenario-level) view -->
        <div
          v-else-if="file.feature"
          class="feature-diff"
        >
          <p
            v-if="file.feature.nameChanged"
            class="feature-rename"
          >
            <span class="muted">Feature:</span>
            <span class="old-path">{{ file.feature.nameBefore || '(unnamed)' }}</span>
            <i class="pi pi-arrow-right path-arrow" />
            <span>{{ file.feature.nameAfter || '(unnamed)' }}</span>
          </p>

          <div
            v-if="file.feature.addedTags.length || file.feature.removedTags.length"
            class="tag-changes"
          >
            <span
              v-for="t in file.feature.addedTags"
              :key="`fa-${t}`"
              class="tag tag-added"
            >+@{{ t }}</span>
            <span
              v-for="t in file.feature.removedTags"
              :key="`fr-${t}`"
              class="tag tag-removed"
            >−@{{ t }}</span>
          </div>

          <!-- Background -->
          <div
            v-if="backgroundChanged(file)"
            class="scenario-block"
          >
            <div class="scenario-head">
              <span class="scenario-name">Background</span>
            </div>
            <div class="step-lines">
              <div
                v-for="(line, i) in file.feature.background"
                :key="`bg-${i}`"
                class="diff-line"
                :class="`diff-${line.type}`"
              >
                <span class="gutter">{{ line.type === 'added' ? '+' : line.type === 'removed' ? '−' : ' ' }}</span>
                <span class="line-text">{{ line.text }}</span>
              </div>
            </div>
          </div>

          <!-- Scenarios -->
          <div
            v-for="(scenario, si) in changedScenarios(file)"
            :key="`sc-${si}-${scenario.name}`"
            class="scenario-block"
            data-testid="git-diff-scenario"
          >
            <div class="scenario-head">
              <span
                class="scenario-badge"
                :class="`scenario-${scenario.changeType}`"
              >{{ scenarioLabel(scenario.changeType) }}</span>
              <span class="scenario-name">
                {{ scenario.isOutline ? 'Scenario Outline: ' : 'Scenario: ' }}{{ scenario.name || '(unnamed)' }}
              </span>
            </div>

            <div
              v-if="scenario.addedTags.length || scenario.removedTags.length"
              class="tag-changes"
            >
              <span
                v-for="t in scenario.addedTags"
                :key="`sa-${t}`"
                class="tag tag-added"
              >+@{{ t }}</span>
              <span
                v-for="t in scenario.removedTags"
                :key="`sr-${t}`"
                class="tag tag-removed"
              >−@{{ t }}</span>
            </div>

            <div
              v-if="scenario.steps.length"
              class="step-lines"
            >
              <div
                v-for="(line, li) in scenario.steps"
                :key="`st-${li}`"
                class="diff-line"
                :class="`diff-${line.type}`"
              >
                <span class="gutter">{{ line.type === 'added' ? '+' : line.type === 'removed' ? '−' : ' ' }}</span>
                <span class="line-text">{{ line.text }}</span>
              </div>
            </div>
          </div>

          <p
            v-if="!changedScenarios(file).length && !backgroundChanged(file) && !file.feature.nameChanged && !file.feature.addedTags.length && !file.feature.removedTags.length"
            class="diff-note"
          >
            No scenario-level changes.
          </p>

          <p
            v-if="unchangedCount(file) > 0"
            class="unchanged-note"
          >
            {{ unchangedCount(file) }} unchanged scenario{{ unchangedCount(file) === 1 ? '' : 's' }} hidden.
          </p>
        </div>

        <!-- Raw text fallback -->
        <div
          v-else-if="file.text"
          class="text-diff"
        >
          <div
            v-for="(line, i) in file.text"
            :key="`tx-${i}`"
            class="diff-line"
            :class="`diff-${line.type}`"
          >
            <span class="gutter">{{ line.type === 'added' ? '+' : line.type === 'removed' ? '−' : ' ' }}</span>
            <span class="line-text">{{ line.text }}</span>
          </div>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.git-diff-viewer {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.diff-empty {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  color: var(--text-color-secondary);
  font-size: 0.875rem;
  padding: 1rem 0;
}

.diff-file {
  border: 1px solid var(--surface-border);
  border-radius: 6px;
  overflow: hidden;
}

.diff-file-header {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.5rem 0.75rem;
  background: var(--surface-ground);
  border-bottom: 1px solid var(--surface-border);
}

.diff-file-path {
  font-family: var(--font-family-monospace, monospace);
  font-size: 0.8125rem;
  word-break: break-all;
}

.old-path {
  text-decoration: line-through;
  opacity: 0.7;
}

.path-arrow {
  font-size: 0.7rem;
  margin: 0 0.25rem;
  opacity: 0.7;
}

.change-badge,
.scenario-badge {
  font-size: 0.6875rem;
  font-weight: 600;
  padding: 0.1rem 0.4rem;
  border-radius: 4px;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  white-space: nowrap;
}

.change-added,
.scenario-added {
  background: rgba(16, 185, 129, 0.15);
  color: #10b981;
}

.change-deleted,
.scenario-removed {
  background: rgba(220, 53, 69, 0.15);
  color: #dc3545;
}

.change-modified,
.scenario-modified {
  background: rgba(245, 158, 11, 0.15);
  color: #f59e0b;
}

.change-renamed {
  background: rgba(59, 130, 246, 0.15);
  color: #3b82f6;
}

.feature-diff,
.text-diff {
  padding: 0.5rem 0.75rem;
}

.feature-rename {
  margin: 0 0 0.5rem;
  font-size: 0.8125rem;
  display: flex;
  align-items: center;
  gap: 0.25rem;
  flex-wrap: wrap;
}

.muted {
  color: var(--text-color-secondary);
}

.scenario-block {
  margin-top: 0.5rem;
  padding-top: 0.5rem;
  border-top: 1px dashed var(--surface-border);
}

.scenario-block:first-child {
  border-top: none;
  padding-top: 0;
}

.scenario-head {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-bottom: 0.25rem;
}

.scenario-name {
  font-size: 0.8125rem;
  font-weight: 600;
}

.tag-changes {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
  margin: 0.25rem 0;
}

.tag {
  font-size: 0.7rem;
  font-family: var(--font-family-monospace, monospace);
  padding: 0.05rem 0.35rem;
  border-radius: 3px;
}

.tag-added {
  background: rgba(16, 185, 129, 0.15);
  color: #10b981;
}

.tag-removed {
  background: rgba(220, 53, 69, 0.15);
  color: #dc3545;
}

.step-lines {
  display: flex;
  flex-direction: column;
}

.diff-line {
  display: flex;
  font-family: var(--font-family-monospace, monospace);
  font-size: 0.78rem;
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-word;
}

.gutter {
  flex: 0 0 1.1rem;
  text-align: center;
  user-select: none;
  opacity: 0.8;
}

.line-text {
  flex: 1;
}

.diff-added {
  background: rgba(16, 185, 129, 0.12);
  color: var(--text-color);
}

.diff-added .gutter {
  color: #10b981;
}

.diff-removed {
  background: rgba(220, 53, 69, 0.12);
  color: var(--text-color);
}

.diff-removed .gutter {
  color: #dc3545;
}

.diff-context {
  color: var(--text-color-secondary);
}

.diff-note {
  padding: 0.5rem 0.75rem;
  font-size: 0.8125rem;
  color: var(--text-color-secondary);
  font-style: italic;
}

.unchanged-note {
  margin: 0.5rem 0 0;
  font-size: 0.75rem;
  color: var(--text-color-secondary);
}
</style>
