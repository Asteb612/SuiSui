/**
 * Structural validation for raw Gherkin text.
 *
 * The scenario store's `parseGherkin()` is deliberately lenient — it never throws
 * and always produces *some* model, even from garbage. That is the right behaviour
 * when loading a file, but it means a bad edit in the raw-text editor would silently
 * corrupt the builder (dropped steps, empty feature name, etc.).
 *
 * This module gates `parseGherkin()` behind a cheap structural check so invalid text
 * surfaces a clear error instead of quietly mangling state (issue #72). It intentionally
 * validates *structure*, not step-definition correctness — that is the job of the
 * existing scenario validation service.
 */

export interface GherkinParseError {
  /** 1-based line number the problem was found on, or 0 when not line-specific. */
  line: number
  message: string
}

const STEP_KEYWORD_RE = /^(Given|When|Then|And|But|\*)\s+/

/**
 * Validate the structure of raw Gherkin text.
 *
 * @returns An array of errors. An empty array means the text is safe to parse.
 */
export function validateGherkinText(content: string): GherkinParseError[] {
  const errors: GherkinParseError[] = []

  if (!content || content.trim() === '') {
    return [{ line: 0, message: 'The feature is empty. Add a "Feature:" line to begin.' }]
  }

  const lines = content.split('\n')

  let hasFeature = false
  let inScenarioOrBackground = false
  let inExamples = false
  // A step that could own a following DataTable, or an Examples: header that owns
  // its own table — anything that legitimises a `|` row on the next line.
  let tableRowAllowed = false
  let inDocString = false

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i] ?? ''
    const trimmed = raw.trim()
    const lineNo = i + 1

    // Doc strings ("""… or ```…): pass their contents through untouched. The parser
    // doesn't model them, but their free text must never be validated as Gherkin.
    if (trimmed.startsWith('"""') || trimmed.startsWith('```')) {
      inDocString = !inDocString
      continue
    }
    if (inDocString) continue

    // Blank lines and comments are always fine and reset nothing structural.
    if (trimmed === '' || trimmed.startsWith('#')) continue

    if (trimmed.startsWith('@')) {
      // A tag line must consist only of @-tags.
      const tokens = trimmed.split(/\s+/)
      if (!tokens.every((t) => t.startsWith('@') && t.length > 1)) {
        errors.push({ line: lineNo, message: `Malformed tag line: "${trimmed}".` })
      }
      tableRowAllowed = false
      continue
    }

    if (trimmed.startsWith('Feature:')) {
      hasFeature = true
      inScenarioOrBackground = false
      inExamples = false
      tableRowAllowed = false
      continue
    }

    if (trimmed.startsWith('Background:')) {
      inScenarioOrBackground = true
      inExamples = false
      tableRowAllowed = false
      continue
    }

    if (trimmed.startsWith('Scenario Outline:') || trimmed.startsWith('Scenario:')) {
      inScenarioOrBackground = true
      inExamples = false
      tableRowAllowed = false
      continue
    }

    if (trimmed.startsWith('Examples:') || trimmed.startsWith('Scenarios:')) {
      inExamples = true
      tableRowAllowed = true
      continue
    }

    if (STEP_KEYWORD_RE.test(trimmed)) {
      if (!inScenarioOrBackground) {
        errors.push({
          line: lineNo,
          message: `Step "${trimmed}" appears before any Scenario or Background.`,
        })
      }
      inExamples = false
      tableRowAllowed = true
      continue
    }

    if (trimmed.startsWith('|')) {
      if (!tableRowAllowed) {
        errors.push({
          line: lineNo,
          message: 'Table row is not attached to a step or an Examples table.',
        })
      } else if (!trimmed.endsWith('|')) {
        errors.push({
          line: lineNo,
          message: `Malformed table row (missing closing "|"): "${trimmed}".`,
        })
      }
      // Examples tables keep accepting rows; a step DataTable does too.
      continue
    }

    // Any other non-empty line is only valid as free description text directly under
    // the Feature: line. Once inside a scenario/background it is an unrecognised line —
    // most often a mistyped step keyword — which the parser would silently drop.
    if (inScenarioOrBackground || inExamples) {
      errors.push({
        line: lineNo,
        message: `Unrecognised line: "${trimmed}". Steps must start with Given/When/Then/And/But.`,
      })
    }
    tableRowAllowed = false
  }

  if (!hasFeature) {
    errors.unshift({ line: 0, message: 'Missing "Feature:" declaration.' })
  }

  return errors
}
