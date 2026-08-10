/**
 * Parse `.feature` content into a shallow structure for the pre-commit diff.
 *
 * Like the other scanners in this package (`parseFeatureOutline`,
 * `parseFeatureSteps`), this is deliberately NOT a full Gherkin parser and it
 * never throws: a malformed file degrades to fewer known scenarios rather than
 * taking down the commit review. It captures exactly what the human-readable
 * diff renders — the feature name and tags, the background body, and each
 * scenario's name, tags, and body (steps plus their attached data-table,
 * doc-string, and `Examples` lines).
 */

export interface ParsedScenario {
  /** Scenario name as authored (placeholders intact). */
  name: string
  /** Tags on the scenario, without the leading `@`. */
  tags: string[]
  isOutline: boolean
  /**
   * The scenario body, one trimmed line each: step lines and their attached
   * argument lines (data-table rows, doc-string delimiters and content,
   * `Examples:` headers and rows). Blank lines and comments are dropped.
   */
  body: string[]
}

export interface ParsedFeature {
  name: string
  /** Feature-level tags, without the leading `@`. */
  tags: string[]
  /** Background body lines (same shape as a scenario body). */
  background: string[]
  scenarios: ParsedScenario[]
}

const FEATURE_LINE = /^Feature\s*:(.*)$/i
const BACKGROUND_LINE = /^Background\s*:/i
const RULE_LINE = /^Rule\s*:/i
const SCENARIO_OUTLINE_LINE = /^(?:Scenario Outline|Scenario Template)\s*:(.*)$/i
const SCENARIO_LINE = /^(?:Scenario|Example)\s*:(.*)$/i

function collectTags(line: string, into: string[]): void {
  for (const piece of line.split(/\s+/)) {
    if (piece.startsWith('@') && piece.length > 1) into.push(piece.slice(1))
  }
}

export function parseFeatureStructure(content: string): ParsedFeature {
  const feature: ParsedFeature = { name: '', tags: [], background: [], scenarios: [] }

  let pendingTags: string[] = []
  /** Where body lines currently accumulate; null outside any body block. */
  let target: string[] | null = null
  /** Inside a doc string, lines are literal text, not Gherkin structure. */
  let inDocString = false
  let docDelim = ''

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim()

    if (inDocString) {
      if (target) target.push(line)
      if (line.startsWith(docDelim)) inDocString = false
      continue
    }

    if (line.startsWith('"""') || line.startsWith('```')) {
      docDelim = line.startsWith('"""') ? '"""' : '```'
      inDocString = true
      if (target) target.push(line)
      continue
    }

    if (line.length === 0 || line.startsWith('#')) continue

    if (line.startsWith('@')) {
      collectTags(line, pendingTags)
      continue
    }

    const outlineMatch = SCENARIO_OUTLINE_LINE.exec(line)
    if (outlineMatch) {
      const scenario: ParsedScenario = {
        name: (outlineMatch[1] ?? '').trim(),
        tags: pendingTags,
        isOutline: true,
        body: [],
      }
      feature.scenarios.push(scenario)
      target = scenario.body
      pendingTags = []
      continue
    }

    const scenarioMatch = SCENARIO_LINE.exec(line)
    if (scenarioMatch) {
      const scenario: ParsedScenario = {
        name: (scenarioMatch[1] ?? '').trim(),
        tags: pendingTags,
        isOutline: false,
        body: [],
      }
      feature.scenarios.push(scenario)
      target = scenario.body
      pendingTags = []
      continue
    }

    const featureMatch = FEATURE_LINE.exec(line)
    if (featureMatch) {
      feature.name = (featureMatch[1] ?? '').trim()
      feature.tags = pendingTags
      pendingTags = []
      target = null
      continue
    }

    if (BACKGROUND_LINE.test(line)) {
      feature.background = []
      target = feature.background
      pendingTags = []
      continue
    }

    if (RULE_LINE.test(line)) {
      // A Rule opens no body of its own; its scenarios follow.
      target = null
      pendingTags = []
      continue
    }

    // Everything else — step lines, `Examples:`, data-table rows, free text —
    // belongs to the current body block if one is open.
    if (target) target.push(line)
  }

  return feature
}
