import { tool } from 'ai';
import { z } from 'zod';
import { buildFactCard } from './fact-card.mjs';
export { createFixedBriefClient, RESOURCE_URL, PAY_TO, USDC, DOMAIN, TYPES } from './client.mjs';
export { FileJournal } from './journal.mjs';
export { buildFactCard } from './fact-card.mjs';
export const evidenceBriefInput = z.object({ maxAgeMinutes: z.number().int().min(1).max(1440).default(120) }).strict();
export function createEvidenceBriefTool({ client, now = () => Date.now() }) {
  if (!client?.fetchBrief) throw new Error('EXPLICIT_BRIEF_CLIENT_REQUIRED');
  return tool({
    description: 'Spend exactly 0.01 native USDC on Base ONCE to fetch a Blockchain IQ research brief, then return a receipt-linked factcard with preserved source dates, missing figures and integrity evidence. It cannot change payment terms or make a trade.',
    inputSchema: evidenceBriefInput,
    toModelOutput: ({ output }) => ({ type: 'text', value: 'Local research factcard saved for the application. Paid research is withheld from model context. Receipt: ' + output.evidence.transaction }),
    execute: async input => {
      // tool() does not runtime-validate direct execute() calls; the boundary does.
      try {
        const validated = evidenceBriefInput.parse(input);
        const { body, evidence } = await client.fetchBrief();
        return buildFactCard(body, evidence, { ...validated, now: now() });
      } catch {
        // SDK error messages can enter model context: never include bought data or signer details.
        throw new Error('EVIDENCE_BRIEF_STOPPED_INSPECT_PRIVATE_JOURNAL_NO_PAYMENT_RETRY');
      }
    },
  });
}
