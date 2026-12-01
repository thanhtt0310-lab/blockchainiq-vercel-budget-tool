# EvidenceBrief for the Vercel AI SDK

**What did the agent actually buy, and which numbers can you use?**

EvidenceBrief turns one Blockchain IQ market brief into a local research factcard. It preserves the publisher's source, observation time, null figures, event time zone and disclaimer. Beside them it records the transaction reported by the merchant and a SHA-256 of the exact saved response bytes.

That hash is a local integrity binding. It is **not** a merchant signature, an independent market-data audit, or proof that a transaction settled.

## Run the real SDK integration without paying

Requires Node 22 or newer. Dependencies and their integrity hashes are pinned in package-lock.json.

~~~sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
npm run demo
~~~

The offline demo uses the actual ai@7.0.187 tool definition, input validation and generateText tool-execution pipeline. Vercel's MockLanguageModelV4 deterministically requests one tool call; an invented fixture supplies the result. No hosted model, wallet, merchant request or money is involved. The output is labeled synthetic.

## The useful difference

A successful HTTP 200 does not make a complete research record. The local factcard:

- retains unavailable figures as null, instead of inventing zeros;
- flags missing BTC/ETH/SOL/XRP rows, duplicate symbols and unexpected price provenance;
- checks the brief-level asOf against the caller's age limit, while explicitly stating that individual price timestamps are absent;
- preserves US Eastern event times, including missing times, without guessing UTC conversions;
- ties the saved bytes to a locally recorded merchant receipt for later reconciliation;
- produces research context, without trades, forecasts or return promises.

The schema is checked at execute(), including direct calls. A malformed paid response fails rather than becoming a plausible-looking factcard.

## One paid run, controlled by the operator

The only paid resource is parameter-free:

- GET https://www.blockchainiq.co/api/x402/v1/brief
- exactly 0.010000 native USDC on Base, chain 8453;
- USDC contract 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913;
- merchant 0x617dA9383fbA67e86137BC4924b8b7E400fB7C9e;
- x402 v2 exact, USD Coin/version 2, EIP-3009 TransferWithAuthorization.

A changed amount, asset, chain, recipient, resource, domain or transfer method stops before the signer is called. There are no approvals, deposits, alternate paid resources or automatic payment retries. Merchant/facilitator gas handling must be checked against the live offer; the client signs only the exact USDC transfer.

The package reads no wallet key or wallet environment variable. Supply an operator-owned module **outside this repository** that exports this callback:

~~~js
export async function signAuthorization({
  authorization, domain, types, primaryType,
  quote, resourceUrl, requestId,
}) {
  // Independently check the fixed terms against your permission.
  // Obtain your wallet only here, after the client has checked the quote.
  // Return a 0x-prefixed 65-byte signature from your approved wallet.
  return approvedWallet.signTypedData({
    domain, types, primaryType, message: authorization,
  });
}
~~~

The callback's authorization has exactly from, to, value, validAfter, validBefore and nonce. The payer is separately pinned by the caller. validAfter is zero; validBefore is at most 180 seconds ahead, bounded by the quote; nonce is 32 random bytes. The client recovers the signature locally and requires the pinned payer.

Do not put initialization that reads a key at module scope: loading the module happens before the quote. The callback, not module loading, is the protected signing boundary. The operator supplies and reviews its own wallet integration.

After reviewing that module and the live offer:

~~~sh
node examples/paid.mjs --pay --payer 0xYOUR_ADDRESS --signer-module /absolute/private/signer.mjs --journal /absolute/private/new-authorized-attempt
~~~

This still runs the tool through the real AI SDK with a deterministic local model. It makes the merchant request; it does not buy an LLM call. A new authorization requires a new explicit business decision, never merely a new journal path.

The CLI saves the purchased factcard privately and prints only transaction/hash/status metadata. It does not print purchased figures or payment signatures.

## Payment state, crash recovery and privacy

FileJournal uses an exclusive invocation lock and a durable one-attempt record. It persists intent before requesting a signature, the signed payload before dispatch, and the complete bounded HTTP response before parsing it. An unknown, failed or interrupted attempt remains consumed. A stale lock is left for human/operator reconciliation, not automatically removed.

A reported successful receipt is labeled merchant_reported_not_independently_verified. Independently inspect the canonical Base receipt, native USDC AuthorizationUsed nonce and the adjacent exact payer-to-merchant Transfer of 10,000 atomic units before counting a settled expense. A balance change alone is insufficient. If receipt lookup is temporarily unavailable, retain the original journal and reconcile it; **do not repurchase**.

Keep the signer, journal, paid response, headers and factcard outside the public checkout. No actual paid response is included in this package. Test fixtures are invented and labeled accordingly.

Blockchain IQ's general terms restrict redistribution and using its data to ground a model. Accordingly, the demonstration does not send purchased research to a hosted LLM, and the tool's toModelOutput returns a receipt-only summary for any subsequent model step. The full factcard stays an application-side result. Do not override that conversion or copy the paid research into model prompts, shared fixtures or public documentation.

## Use the exported tool

~~~js
import {
  createFixedBriefClient, FileJournal, createEvidenceBriefTool,
} from './src/index.mjs';

const client = createFixedBriefClient({
  payer: operatorApprovedAddress,
  signAuthorization: operatorApprovedSigner,
  journal: new FileJournal(operatorPrivateDirectory),
});
const evidenceBrief = createEvidenceBriefTool({ client });
// Pass evidenceBrief to an AI SDK tools map.
// Application code may render the returned local factcard;
// model-facing conversion withholds the purchased research.
~~~

The model input exposes only maxAgeMinutes (1–1440). It cannot select a URL, payee, token, price, payer, signing method or extra purchase.

## Verification

Tests cover the actual SDK invoking the tool, schema rejection before client execution, fixed payment terms, signature recovery, replay/crash guards, disk locking, HTTP failure capture, null/freshness/provenance handling and withholding research from model context. No test contacts a provider or uses a funded wallet.

## Recorded paid demonstration

The published integration completed one real paid `/brief` request on Base on 1 December 2026 (UTC). The native USDC cost was 0.010000, with network gas paid by the facilitator. The transaction is [0xedf9b0652a3f27614834a211874ed5e10b2ab3c6366381871410ce04fdde52d1](https://basescan.org/tx/0xedf9b0652a3f27614834a211874ed5e10b2ab3c6366381871410ce04fdde52d1).

[Sanitized receipt metadata](proof/paid-call.json) records independent canonical receipt verification and a local SHA-256 of the privately saved response. The hash is a local record, not a merchant-signed attestation of the data. Purchased research, signatures and the private journal remain outside this repository. This demonstration does not establish contest acceptance or a prize payment.

## Contest status and sources

Prepared as an original, AI-assisted entry for the **2026 Happy Holidays Build Contest**, Vercel AI SDK slot. The $100 USDC award is competitive and uncertain; this repository is not a claim of acceptance, payment or endorsement. The numbered rules require an actual paid call and submission by email, and a winning repository must remain public for at least 90 days after payment. Publication and email submission are separate operator actions.

- Contest rules: https://www.blockchainiq.co/happy-holidays
- Public API catalogue and response contract: https://www.blockchainiq.co/api/x402/v1
- API/agent guide: https://www.blockchainiq.co/agents
- Data-use terms: https://www.blockchainiq.co/terms
- Vercel tools reference: https://ai-sdk.dev/docs/foundations/tools

MIT license applies to this original code. It does not grant rights in Blockchain IQ's data or branding.
