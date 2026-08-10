/**
 * A minimal LCS line differ used by both the raw-text and scenario-body diffs.
 *
 * Kept dependency-free and pure so it can live in `@suisui/shared` and be shared
 * across the IPC boundary's two ends. It is not a Myers diff — a classic
 * longest-common-subsequence table is more than enough for the small inputs a
 * pre-commit review shows, and it degrades safely on pathologically large ones.
 */

export type DiffOpType = 'context' | 'added' | 'removed'

export interface DiffOp {
  type: DiffOpType
  value: string
}

/**
 * Above this many cells (before.length * after.length) the O(n·m) table is
 * skipped in favour of a coarse "everything removed then everything added"
 * diff, so a giant generated file can never hang the review. Feature files are
 * tiny; this only ever bites on large non-feature blobs.
 */
const MAX_LCS_CELLS = 4_000_000

/** Coarse fallback: list every old line as removed, then every new line as added. */
function coarseDiff(before: string[], after: string[]): DiffOp[] {
  const ops: DiffOp[] = []
  for (const value of before) ops.push({ type: 'removed', value })
  for (const value of after) ops.push({ type: 'added', value })
  return ops
}

/**
 * Diff two arrays of lines into an ordered list of context/added/removed ops.
 * Unchanged lines appear as `context`, in original order.
 */
export function diffLines(before: string[], after: string[]): DiffOp[] {
  const n = before.length
  const m = after.length

  if (n === 0 && m === 0) return []
  if (n === 0) return after.map((value) => ({ type: 'added' as const, value }))
  if (m === 0) return before.map((value) => ({ type: 'removed' as const, value }))
  if (n * m > MAX_LCS_CELLS) return coarseDiff(before, after)

  // lcs[i][j] = length of the LCS of before[i..] and after[j..].
  const lcs: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0))
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      if (before[i] === after[j]) {
        lcs[i]![j] = lcs[i + 1]![j + 1]! + 1
      } else {
        lcs[i]![j] = Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!)
      }
    }
  }

  const ops: DiffOp[] = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (before[i] === after[j]) {
      ops.push({ type: 'context', value: before[i]! })
      i++
      j++
    } else if (lcs[i + 1]![j]! >= lcs[i]![j + 1]!) {
      ops.push({ type: 'removed', value: before[i]! })
      i++
    } else {
      ops.push({ type: 'added', value: after[j]! })
      j++
    }
  }
  while (i < n) ops.push({ type: 'removed', value: before[i++]! })
  while (j < m) ops.push({ type: 'added', value: after[j++]! })

  return ops
}

/** Split content into lines, normalizing CRLF and dropping a single trailing newline. */
export function toLines(content: string): string[] {
  if (content === '') return []
  return content.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n')
}
