import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, sep, basename } from 'node:path';
import { FileJournal } from '../src/journal.mjs';
test('disk journal survives new process-style instance and locks concurrent invocation',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'biq-dummy-'));
  try {
    const a=new FileJournal(dir),b=new FileJournal(dir);
    await a.runExclusive(async()=>{await a.begin({testOnly:true});await assert.rejects(b.runExclusive(()=>assert.fail()),/LOCK_HELD/);await a.record('test-stage',{value:1});});
    assert(await b.hasAttempt());await assert.rejects(b.runExclusive(()=>b.begin({another:true})),{code:'EEXIST'});
    assert.equal(JSON.parse(await readFile(a.path,'utf8')).stages.length,1);
  } finally { assert(resolve(dir).startsWith(resolve(tmpdir())+sep) && basename(dir).startsWith('biq-dummy-')); await rm(dir,{recursive:true,force:true}); }
});
