import { createEvidenceBriefTool } from '../src/index.mjs';
import { runThroughSdk } from '../src/sdk-runner.mjs';
import { syntheticBrief, syntheticEvidence, NOW } from '../fixtures/synthetic.mjs';
const client = { fetchBrief: async () => ({ body: syntheticBrief(), evidence: syntheticEvidence() }) };
const card = await runThroughSdk(createEvidenceBriefTool({ client, now: () => NOW }));
console.log(JSON.stringify({ mode: 'OFFLINE_SYNTHETIC_NO_MODEL_NO_PAYMENT', sdk: 'ai@7.0.187', card }, null, 2));
