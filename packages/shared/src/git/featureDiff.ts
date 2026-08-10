import type { FeatureDiff, ScenarioDiff, StepDiffLine } from '../types/gitDiff'
import { diffLines } from './lineDiff'
import { parseFeatureStructure, type ParsedScenario } from './parseFeatureStructure'

/** Set difference a \ b, preserving order and dropping duplicates. */
function subtractTags(a: string[], b: string[]): string[] {
  const bSet = new Set(b)
  const seen = new Set<string>()
  const out: string[] = []
  for (const t of a) {
    if (!bSet.has(t) && !seen.has(t)) {
      seen.add(t)
      out.push(t)
    }
  }
  return out
}

function bodyToDiff(before: string[], after: string[]): StepDiffLine[] {
  return diffLines(before, after).map((op) => ({ type: op.type, text: op.value }))
}

function everyLine(body: string[], type: 'added' | 'removed'): StepDiffLine[] {
  return body.map((text) => ({ type, text }))
}

function scenariosEqual(a: ParsedScenario, b: ParsedScenario): boolean {
  if (a.body.length !== b.body.length) return false
  for (let i = 0; i < a.body.length; i++) {
    if (a.body[i] !== b.body[i]) return false
  }
  return subtractTags(a.tags, b.tags).length === 0 && subtractTags(b.tags, a.tags).length === 0
}

/**
 * Compute a scenario-level diff between two versions of a `.feature` file.
 *
 * Scenarios are aligned by name (a stable, human-meaningful key): a name present
 * only in the new version is `added`, only in the old is `removed`, in both with
 * differing steps or tags is `modified`, otherwise `unchanged`. Duplicate names
 * are matched in document order. Kept/added scenarios are listed in new-file
 * order, with any removed scenarios appended after them.
 */
export function computeFeatureDiff(before: string, after: string): FeatureDiff {
  const a = parseFeatureStructure(before)
  const b = parseFeatureStructure(after)

  // Queue before-scenarios by name so duplicates align in order.
  const beforeByName = new Map<string, ParsedScenario[]>()
  for (const s of a.scenarios) {
    const list = beforeByName.get(s.name) ?? []
    list.push(s)
    beforeByName.set(s.name, list)
  }
  const consumed = new Set<ParsedScenario>()

  const scenarios: ScenarioDiff[] = []

  for (const afterScenario of b.scenarios) {
    const queue = beforeByName.get(afterScenario.name)
    const match = queue && queue.length > 0 ? queue.shift()! : undefined

    if (!match) {
      scenarios.push({
        name: afterScenario.name,
        changeType: 'added',
        isOutline: afterScenario.isOutline,
        addedTags: [...new Set(afterScenario.tags)],
        removedTags: [],
        steps: everyLine(afterScenario.body, 'added'),
      })
      continue
    }

    consumed.add(match)
    const unchanged = scenariosEqual(match, afterScenario)
    scenarios.push({
      name: afterScenario.name,
      changeType: unchanged ? 'unchanged' : 'modified',
      isOutline: afterScenario.isOutline,
      addedTags: subtractTags(afterScenario.tags, match.tags),
      removedTags: subtractTags(match.tags, afterScenario.tags),
      steps: unchanged ? [] : bodyToDiff(match.body, afterScenario.body),
    })
  }

  // Anything in the old file never matched is a removal.
  for (const beforeScenario of a.scenarios) {
    if (consumed.has(beforeScenario)) continue
    scenarios.push({
      name: beforeScenario.name,
      changeType: 'removed',
      isOutline: beforeScenario.isOutline,
      addedTags: [],
      removedTags: [...new Set(beforeScenario.tags)],
      steps: everyLine(beforeScenario.body, 'removed'),
    })
  }

  return {
    nameBefore: a.name,
    nameAfter: b.name,
    nameChanged: a.name !== b.name,
    addedTags: subtractTags(b.tags, a.tags),
    removedTags: subtractTags(a.tags, b.tags),
    background: bodyToDiff(a.background, b.background),
    scenarios,
  }
}

/**
 * True when a feature diff carries something worth showing as a scenario view.
 * When false (e.g. the file is unparseable garbage that still changed), callers
 * fall back to the raw text diff.
 */
export function featureDiffIsMeaningful(diff: FeatureDiff): boolean {
  if (diff.nameChanged) return true
  if (diff.addedTags.length > 0 || diff.removedTags.length > 0) return true
  if (diff.background.some((l) => l.type !== 'context')) return true
  return diff.scenarios.some((s) => s.changeType !== 'unchanged')
}
