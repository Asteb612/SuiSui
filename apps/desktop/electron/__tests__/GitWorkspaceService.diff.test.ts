import { beforeEach, describe, expect, it, vi } from 'vitest'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import git from 'isomorphic-git'
import { GitWorkspaceService } from '../services/GitWorkspaceService'

vi.mock('isomorphic-git', () => {
  const api = {
    statusMatrix: vi.fn(),
    resolveRef: vi.fn(),
    readBlob: vi.fn(),
  }
  return { default: api }
})

vi.mock('../services/WorkspaceMeta', () => ({
  readMeta: vi.fn(async () => null),
  writeMeta: vi.fn(async () => undefined),
  withWorkspaceLock: vi.fn(async (_localPath: string, fn: () => Promise<unknown>) => fn()),
}))

const gitMock = vi.mocked(git, true)

/** Make readBlob resolve HEAD content from a { path: content } map. */
function headBlobs(map: Record<string, string>): void {
  gitMock.readBlob.mockImplementation(async (opts: { filepath: string }) => {
    const content = map[opts.filepath]
    if (content === undefined) throw new Error('not found at HEAD')
    return { blob: new TextEncoder().encode(content) } as unknown as Awaited<ReturnType<typeof git.readBlob>>
  })
}

async function writeWorkdir(dir: string, files: Record<string, string>): Promise<void> {
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(dir, rel)
    await fs.mkdir(path.dirname(full), { recursive: true })
    await fs.writeFile(full, content, 'utf8')
  }
}

describe('GitWorkspaceService.getDiff', () => {
  let service: GitWorkspaceService

  beforeEach(() => {
    vi.clearAllMocks()
    service = new GitWorkspaceService()
    gitMock.resolveRef.mockResolvedValue('head-oid')
  })

  it('renders a modified .feature file as a scenario-level diff', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'suisui-diff-mod-'))
    const before = 'Feature: Login\n  Scenario: Valid\n    Given I am on the "login" page'
    const after = `${before}\n    Then I should see "Welcome"`
    await writeWorkdir(dir, { 'features/login.feature': after })
    headBlobs({ 'features/login.feature': before })

    gitMock.statusMatrix.mockResolvedValue([
      ['features/login.feature', 1, 2, 1],
    ] as unknown as Awaited<ReturnType<typeof git.statusMatrix>>)

    const result = await service.getDiff(dir)

    expect(result.files).toHaveLength(1)
    const fd = result.files[0]!
    expect(fd.path).toBe('features/login.feature')
    expect(fd.changeType).toBe('modified')
    expect(fd.isFeature).toBe(true)
    expect(fd.feature).toBeDefined()
    const scenario = fd.feature!.scenarios.find((s) => s.name === 'Valid')
    expect(scenario?.changeType).toBe('modified')
    expect(scenario?.steps).toContainEqual({ type: 'added', text: 'Then I should see "Welcome"' })
  })

  it('falls back to a raw text diff for a non-feature file', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'suisui-diff-text-'))
    await writeWorkdir(dir, { 'steps/foo.steps.ts': 'const a = 2\n' })
    headBlobs({ 'steps/foo.steps.ts': 'const a = 1\n' })

    gitMock.statusMatrix.mockResolvedValue([
      ['steps/foo.steps.ts', 1, 2, 1],
    ] as unknown as Awaited<ReturnType<typeof git.statusMatrix>>)

    const result = await service.getDiff(dir)
    const fd = result.files[0]!
    expect(fd.isFeature).toBe(false)
    expect(fd.feature).toBeUndefined()
    expect(fd.text).toBeDefined()
    expect(fd.text).toContainEqual({ type: 'added', text: 'const a = 2' })
    expect(fd.text).toContainEqual({ type: 'removed', text: 'const a = 1' })
  })

  it('reports a deleted feature file with null working-tree content', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'suisui-diff-del-'))
    const content = 'Feature: Gone\n  Scenario: A\n    Given x'
    headBlobs({ 'features/gone.feature': content })

    gitMock.statusMatrix.mockResolvedValue([
      ['features/gone.feature', 1, 0, 0],
    ] as unknown as Awaited<ReturnType<typeof git.statusMatrix>>)

    const result = await service.getDiff(dir)
    const fd = result.files[0]!
    expect(fd.changeType).toBe('deleted')
    const scenario = fd.feature!.scenarios.find((s) => s.name === 'A')
    expect(scenario?.changeType).toBe('removed')
  })

  it('collapses an identical delete + add into a single rename', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'suisui-diff-rename-'))
    const content = 'Feature: Move\n  Scenario: A\n    Given x'
    await writeWorkdir(dir, { 'features/new.feature': content })
    headBlobs({ 'features/old.feature': content })

    gitMock.statusMatrix.mockResolvedValue([
      ['features/old.feature', 1, 0, 0],
      ['features/new.feature', 0, 2, 0],
    ] as unknown as Awaited<ReturnType<typeof git.statusMatrix>>)

    const result = await service.getDiff(dir)
    expect(result.files).toHaveLength(1)
    const fd = result.files[0]!
    expect(fd.changeType).toBe('renamed')
    expect(fd.path).toBe('features/new.feature')
    expect(fd.oldPath).toBe('features/old.feature')
  })

  it('treats a new untracked feature file as added', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'suisui-diff-add-'))
    const content = 'Feature: New\n  Scenario: A\n    Given x'
    await writeWorkdir(dir, { 'features/new.feature': content })

    gitMock.statusMatrix.mockResolvedValue([
      ['features/new.feature', 0, 2, 0],
    ] as unknown as Awaited<ReturnType<typeof git.statusMatrix>>)

    const result = await service.getDiff(dir)
    const fd = result.files[0]!
    expect(fd.changeType).toBe('added')
    expect(gitMock.readBlob).not.toHaveBeenCalled()
    const scenario = fd.feature!.scenarios.find((s) => s.name === 'A')
    expect(scenario?.changeType).toBe('added')
  })
})
