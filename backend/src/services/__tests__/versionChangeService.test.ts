/** Merging and undoing in real repositories, with the project at the root and in a subfolder. */
import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { config } from '../../kernel/config.js';
import { diffModels } from '../logicalDiff.js';
import { EMPTY_TREE, loadModelSnapshot } from '../modelSnapshotLoader.js';
import { applyChange, previewChange, previewSave, saveVersion } from '../versionChangeService.js';
import { versionService } from '../versionService.js';

jest.mock('../../utils/logger');
jest.mock('../projectReload', () => ({ reloadProject: jest.fn() }));
jest.setTimeout(60_000); // starts git many times

const entity = (uuid: string, name: string, extra = '') => `entities:\n  - uuid: ${uuid}\n    name: ${name}\n    attributes: []\n${extra}`;

describe.each([['at the root of its repository', ''], ['in a subfolder', 'models/shop/']])('a project %s', (_, prefix) => {
  const before = config.dataDir;
  let repo: string;
  const at = (file: string) => path.join(repo, prefix, file);
  const git = (...args: string[]) => execFileSync('git', args, { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  const save = (message: string, files: Record<string, string>) => {
    for (const [file, text] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(at(file)), { recursive: true });
      fs.writeFileSync(at(file), text);
    }
    git('add', '-A');
    git('commit', '-q', '-m', message);
    return git('rev-parse', 'HEAD');
  };

  beforeEach(() => {
    repo = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dico-change-')));
    git('init', '-q');
    git('config', 'user.name', 't');
    git('config', 'user.email', 't@example.com');
    git('config', 'core.autocrlf', 'false');
    git('checkout', '-q', '-b', 'main');
    config.dataDir = path.join(repo, prefix);
    save('first', { 'dico.config.json': '{}', 'sales/package.yaml': 'name: sales\n', 'sales/Order.model.yaml': entity('o1', 'Order') });
  });
  afterEach(() => {
    expect(git('worktree', 'list').split('\n')).toHaveLength(1); // no copy left behind
    config.dataDir = before;
    fs.rmSync(repo, { recursive: true, force: true });
  });

  const branch = (name: string, work: () => void) => {
    git('checkout', '-q', '-b', name);
    work();
    git('checkout', '-q', 'main');
  };

  it('gets the changes of the chosen workspace, exactly as previewed', async () => {
    branch('draft', () => save('add invoice', { 'sales/Invoice.model.yaml': entity('i1', 'Invoice') }));
    save('add line', { 'sales/Line.model.yaml': entity('l1', 'Line') });

    const preview = await previewChange({ type: 'merge', source: 'draft' });
    expect(preview).toMatchObject({ files: ['sales/Invoice.model.yaml'], filesOutside: [], conflicts: [], unsaved: [], empty: false });
    expect(preview.problem).toBeUndefined();
    expect(fs.existsSync(at('sales/Invoice.model.yaml'))).toBe(false);
    const diff = diffModels(await loadModelSnapshot({ type: 'git-ref', ref: preview.head }), await loadModelSnapshot({ type: 'git-ref', ref: preview.result }));
    expect(diff.summary.entities).toMatchObject({ added: 1, removed: 0, changed: 0 });

    const { commit } = await applyChange({ type: 'merge', source: 'draft' }, preview);
    expect(git('rev-parse', 'HEAD')).toBe(commit);
    expect(git('rev-parse', '--abbrev-ref', 'HEAD')).toBe('main');
    expect(git('rev-parse', 'HEAD^{tree}')).toBe(preview.result);
    expect(git('status', '--porcelain')).toBe('');
    expect(fs.existsSync(at('sales/Invoice.model.yaml'))).toBe(true);
    expect(await previewChange({ type: 'merge', source: 'draft' })).toMatchObject({ empty: true, problem: expect.stringContaining('already merged') });
  });

  it('changes nothing when both sides changed the same lines', async () => {
    branch('draft', () => save('theirs', { 'sales/Order.model.yaml': entity('o1', 'Purchase') }));
    const head = save('ours', { 'sales/Order.model.yaml': entity('o1', 'Sale') });

    const preview = await previewChange({ type: 'merge', source: 'draft' });
    expect(preview.conflicts).toEqual([`${prefix}sales/Order.model.yaml`]);
    await expect(applyChange({ type: 'merge', source: 'draft' }, preview)).rejects.toMatchObject({ status: 409 });
    expect(git('rev-parse', 'HEAD')).toBe(head);
    expect(git('status', '--porcelain')).toBe('');
    expect(fs.readFileSync(at('sales/Order.model.yaml'), 'utf8')).toContain('Sale');
  });

  it('refuses a result that is no valid model, though git sees no conflict', async () => {
    branch('draft', () => save('theirs', { 'sales/InvoiceA.model.yaml': entity('i1', 'Invoice') }));
    const head = save('ours', { 'sales/InvoiceB.model.yaml': entity('i2', 'Invoice') });

    const preview = await previewChange({ type: 'merge', source: 'draft' });
    expect(preview.conflicts).toEqual([]);
    expect(preview.problem).toMatch(/can't be read.*Invoice/s);
    await expect(applyChange({ type: 'merge', source: 'draft' }, preview)).rejects.toThrow(/Invoice/);
    expect(git('rev-parse', 'HEAD')).toBe(head);
  });

  it('refuses with unsaved work, and when something was saved since the preview', async () => {
    branch('draft', () => save('add invoice', { 'sales/Invoice.model.yaml': entity('i1', 'Invoice') }));
    const preview = await previewChange({ type: 'merge', source: 'draft' });

    fs.writeFileSync(at('sales/New.model.yaml'), entity('n1', 'New'));
    expect((await previewChange({ type: 'merge', source: 'draft' })).unsaved).toEqual(['sales/New.model.yaml']);
    expect(await versionService.getWorkingTreeStatus()).toEqual({ clean: false, files: ['sales/New.model.yaml'] });
    await expect(applyChange({ type: 'merge', source: 'draft' }, preview)).rejects.toThrow('Save them first');

    git('add', '-A');
    git('commit', '-q', '-m', 'new');
    await expect(applyChange({ type: 'merge', source: 'draft' }, preview)).rejects.toThrow('changed since this preview');
    expect(fs.existsSync(at('sales/Invoice.model.yaml'))).toBe(false);
  });

  it('undoes one version and keeps the later ones', async () => {
    const wrong = save('add wrong', { 'sales/Wrong.model.yaml': entity('w1', 'Wrong') });
    save('add line', { 'sales/Line.model.yaml': entity('l1', 'Line') });

    const preview = await previewChange({ type: 'undo', commit: wrong });
    expect(preview.files).toEqual(['sales/Wrong.model.yaml']);
    expect(await versionService.revertToCommit(wrong, preview)).toMatchObject({ success: true, newCommitHash: git('rev-parse', 'HEAD') });
    expect(git('log', '-1', '--format=%s')).toBe('Undo "add wrong"');
    expect(fs.existsSync(at('sales/Wrong.model.yaml'))).toBe(false);
    expect(fs.existsSync(at('sales/Line.model.yaml'))).toBe(true);
    expect((await previewChange({ type: 'undo', commit: wrong })).empty).toBe(true);
  });

  it('saves changed, new and deleted files of the project, and nothing else', async () => {
    save('add line', { 'sales/Line.model.yaml': entity('l1', 'Line') });
    fs.writeFileSync(at('sales/Order.model.yaml'), entity('o1', 'Purchase'));
    fs.writeFileSync(at('sales/New.model.yaml'), entity('n1', 'New'));
    fs.rmSync(at('sales/Line.model.yaml'));
    if (prefix) fs.writeFileSync(path.join(repo, 'README.md'), 'hello');

    const preview = await previewSave();
    expect(preview.head).toBe(git('rev-parse', 'HEAD'));
    expect(preview.files.sort((a, b) => a.path.localeCompare(b.path))).toEqual([
      { path: 'sales/Line.model.yaml', status: 'removed' },
      { path: 'sales/New.model.yaml', status: 'added' },
      { path: 'sales/Order.model.yaml', status: 'changed' },
    ]);

    const { commit, files } = await saveVersion('my changes');
    expect(files.sort()).toEqual(['sales/Line.model.yaml', 'sales/New.model.yaml', 'sales/Order.model.yaml']);
    expect(git('rev-parse', 'HEAD')).toBe(commit);
    expect(git('log', '-1', '--format=%s')).toBe('my changes');
    expect(git('status', '--porcelain')).toBe(prefix ? '?? README.md' : '');
    expect((await previewSave()).files).toEqual([]);
    await expect(saveVersion('again')).rejects.toThrow('nothing to save');
  });

  it('previews and saves the very first version', async () => {
    git('update-ref', '-d', 'HEAD');
    const preview = await previewSave();
    expect(preview.head).toBe(EMPTY_TREE);
    expect(preview.files).toHaveLength(3);
    expect(preview.files.every((f) => f.status === 'added')).toBe(true);
    expect((await saveVersion('first')).files).toHaveLength(3);
  });

  it('undoes a merge', async () => {
    branch('draft', () => save('add invoice', { 'sales/Invoice.model.yaml': entity('i1', 'Invoice') }));
    save('add line', { 'sales/Line.model.yaml': entity('l1', 'Line') });
    const { commit } = await applyChange({ type: 'merge', source: 'draft' });
    await applyChange({ type: 'undo', commit });
    expect(fs.existsSync(at('sales/Invoice.model.yaml'))).toBe(false);
    expect(fs.existsSync(at('sales/Line.model.yaml'))).toBe(true);
  });

  it('says why something can\'t be done', async () => {
    const first = git('rev-list', '--max-parents=0', 'HEAD');
    await expect(previewChange({ type: 'undo', commit: first })).rejects.toThrow('nothing before it');
    await expect(previewChange({ type: 'merge', source: 'nowhere' })).rejects.toThrow('"nowhere" can\'t be read');
    let other = '';
    branch('draft', () => { other = save('add invoice', { 'sales/Invoice.model.yaml': entity('i1', 'Invoice') }); });
    await expect(previewChange({ type: 'undo', commit: other })).rejects.toThrow('not part of the current workspace');
  });

  it('tells which files outside the project change', async () => {
    if (!prefix) return;
    branch('draft', () => {
      fs.writeFileSync(path.join(repo, 'README.md'), 'hello');
      save('add invoice', { 'sales/Invoice.model.yaml': entity('i1', 'Invoice') });
    });
    expect(await previewChange({ type: 'merge', source: 'draft' })).toMatchObject({ files: ['sales/Invoice.model.yaml'], filesOutside: ['README.md'] });
  });
});
