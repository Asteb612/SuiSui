import type { TextDiffLine } from '../types/gitDiff'
import { diffLines, toLines } from './lineDiff'

/**
 * Raw line-level diff of two file versions — the fallback view for non-feature
 * files (and for `.feature` files too malformed to yield a scenario view).
 */
export function computeTextDiff(before: string, after: string): TextDiffLine[] {
  return diffLines(toLines(before), toLines(after)).map((op) => ({
    type: op.type,
    text: op.value,
  }))
}

/**
 * Heuristic binary sniff: a NUL byte in the first chunk means "don't try to
 * render this as text". Mirrors what git itself does to decide `Binary files
 * differ`. Cheap and good enough for a review UI.
 */
export function looksBinary(content: string): boolean {
  const limit = Math.min(content.length, 8000)
  for (let i = 0; i < limit; i++) {
    if (content.charCodeAt(i) === 0) return true
  }
  return false
}
