import type { FileChangeType, FileDiff } from '../types/gitDiff'
import { computeFeatureDiff, featureDiffIsMeaningful } from './featureDiff'
import { computeTextDiff, looksBinary } from './textDiff'

/** True for paths the scenario-level view knows how to render. */
export function isFeaturePath(filePath: string): boolean {
  return filePath.toLowerCase().endsWith('.feature')
}

export interface BuildFileDiffInput {
  /** Current path (new path for renames, old path for deletions). */
  path: string
  /** Previous path when renamed. */
  oldPath?: string
  changeType: FileChangeType
  /** HEAD content, or null when the file is newly added. */
  before: string | null
  /** Working-tree content, or null when the file is deleted. */
  after: string | null
}

/**
 * Turn one changed file's before/after content into a renderable `FileDiff`.
 *
 * Pure and side-effect-free — the git reads happen in the main-process service;
 * this only decides how to present what was read: the scenario view for
 * `.feature` files (with a raw-text fallback when they don't parse into anything
 * meaningful), a raw line diff for everything else, and a binary marker when the
 * bytes aren't text.
 */
export function buildFileDiff(input: BuildFileDiffInput): FileDiff {
  const before = input.before ?? ''
  const after = input.after ?? ''
  const base = {
    path: input.path,
    changeType: input.changeType,
    ...(input.oldPath ? { oldPath: input.oldPath } : {}),
  }

  if (looksBinary(before) || looksBinary(after)) {
    return { ...base, isFeature: isFeaturePath(input.path), binary: true }
  }

  if (isFeaturePath(input.path)) {
    const feature = computeFeatureDiff(before, after)
    if (featureDiffIsMeaningful(feature)) {
      return { ...base, isFeature: true, feature, binary: false }
    }
    // Parsed to nothing meaningful (e.g. malformed) but bytes differ — show raw.
    return { ...base, isFeature: true, text: computeTextDiff(before, after), binary: false }
  }

  return { ...base, isFeature: false, text: computeTextDiff(before, after), binary: false }
}
