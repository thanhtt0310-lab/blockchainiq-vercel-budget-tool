import { mkdir, open, readFile, rename, unlink } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { randomUUID } from 'node:crypto';
/** Keep this directory outside a repository, or ignored and private. Never publish it. */
export class FileJournal {
  constructor(directory) {
    this.directory = resolve(directory);
    this.path = join(this.directory, 'attempt.json');
    this.lock = join(this.directory, 'invocation.lock');
  }
  async runExclusive(fn) {
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    let lock;
    try { lock = await open(this.lock, 'wx', 0o600); }
    catch (e) { if (e.code === 'EEXIST') throw new Error('JOURNAL_LOCK_HELD_RECONCILE'); throw e; }
    try { await lock.writeFile(JSON.stringify({ pid: process.pid, at: new Date().toISOString() })); await lock.sync(); return await fn(); }
    finally { await lock.close(); await unlink(this.lock); }
  }
  async hasAttempt() {
    try { await readFile(this.path); return true; }
    catch (e) { if (e.code === 'ENOENT') return false; throw e; }
  }
  async begin(intent) {
    const f = await open(this.path, 'wx', 0o600);
    try { await f.writeFile(JSON.stringify({ intent, stages: [] }, null, 2)); await f.sync(); }
    finally { await f.close(); }
  }
  async record(stage, data) {
    const state = JSON.parse(await readFile(this.path, 'utf8'));
    state.stages.push({ stage, data, at: new Date().toISOString() });
    const tmp = this.path + '.tmp-' + randomUUID();
    const f = await open(tmp, 'wx', 0o600);
    try { await f.writeFile(JSON.stringify(state, null, 2)); await f.sync(); }
    finally { await f.close(); }
    await rename(tmp, this.path);
  }
}
