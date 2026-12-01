import { pathToFileURL, fileURLToPath } from 'node:url';
import { resolve, relative, isAbsolute, join } from 'node:path';
import { writeFile } from 'node:fs/promises';
import { createFixedBriefClient, FileJournal, createEvidenceBriefTool } from '../src/index.mjs';
import { runThroughSdk } from '../src/sdk-runner.mjs';
const usage = 'Explicit paid run: node examples/paid.mjs --pay --payer 0x... --signer-module /absolute/operator-owned-signer.mjs --journal /absolute/private/journal-directory';
const args = process.argv.slice(2);
if (args.length !== 7 || args[0] !== '--pay' || args[1] !== '--payer' || args[3] !== '--signer-module' || args[5] !== '--journal') throw new Error(usage);
const payer = args[2], modulePath = args[4], directory = args[6];
if (!isAbsolute(modulePath) || !isAbsolute(directory)) throw new Error('SIGNER_AND_PRIVATE_JOURNAL_PATHS_MUST_BE_ABSOLUTE');
const root = fileURLToPath(new URL('../', import.meta.url));
const inside = p => { const r = relative(root, resolve(p)); return r === '' || (!r.startsWith('..') && !isAbsolute(r)); };
if (inside(modulePath) || inside(directory)) throw new Error('KEEP_SIGNER_AND_PAID_DATA_OUTSIDE_THIS_REPOSITORY');
try {
  // Loading the operator's module must not itself read a key. Its callback follows quote validation.
  const { signAuthorization } = await import(pathToFileURL(modulePath).href);
  const journal = new FileJournal(directory);
  const client = createFixedBriefClient({ payer, signAuthorization, journal });
  const card = await runThroughSdk(createEvidenceBriefTool({ client }));
  await writeFile(join(directory, 'fact-card.json'), JSON.stringify(card,null,2), { mode: 0o600, flag: 'wx' });
  console.log(JSON.stringify({
    status: 'goods_received_receipt_requires_independent_chain_audit',
    transaction: card.evidence.transaction, bodySha256: card.evidence.bodySha256,
    chainId: card.evidence.chainId, amountAtomic: card.evidence.amountAtomic,
    reportSavedPrivately: true,
  },null,2));
} catch {
  // Do not echo private remote bodies or signer error messages.
  console.error('Stopped. Inspect the private journal and reconcile the original nonce/transaction. Do not rerun with a new journal or signer.');
  process.exitCode = 2;
}
