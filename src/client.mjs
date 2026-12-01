import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { recoverTypedDataAddress } from 'viem';

export const RESOURCE_URL = 'https://www.blockchainiq.co/api/x402/v1/brief';
export const PAY_TO = '0x617dA9383fbA67e86137BC4924b8b7E400fB7C9e';
export const USDC = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
export const DOMAIN = Object.freeze({ name: 'USD Coin', version: '2', chainId: 8453, verifyingContract: USDC });
export const TYPES = { TransferWithAuthorization: [
  { name: 'from', type: 'address' }, { name: 'to', type: 'address' },
  { name: 'value', type: 'uint256' }, { name: 'validAfter', type: 'uint256' },
  { name: 'validBefore', type: 'uint256' }, { name: 'nonce', type: 'bytes32' },
]};
const same = (a,b) => typeof a === 'string' && a.toLowerCase() === b.toLowerCase();
const assert = (test, code) => { if (!test) throw new Error(code); };
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

export function validateQuote(q) {
  assert(q?.x402Version === 2 && q.resource?.url === RESOURCE_URL, 'QUOTE_RESOURCE_OR_VERSION_CHANGED');
  const options = q.accepts?.filter(a => a.scheme === 'exact' && a.network === 'eip155:8453' && same(a.asset, USDC));
  assert(options?.length === 1, 'NATIVE_BASE_USDC_OPTION_MISSING_OR_AMBIGUOUS');
  const a = options[0];
  assert(a.amount === '10000' && same(a.payTo, PAY_TO), 'QUOTE_AMOUNT_OR_RECIPIENT_CHANGED');
  assert(Number.isInteger(a.maxTimeoutSeconds) && a.maxTimeoutSeconds >= 60 && a.maxTimeoutSeconds <= 300, 'QUOTE_TIMEOUT_CHANGED');
  assert(a.extra?.name === 'USD Coin' && a.extra?.version === '2', 'QUOTE_USDC_DOMAIN_CHANGED');
  assert(!a.extra.assetTransferMethod || a.extra.assetTransferMethod === 'eip3009', 'OTHER_TRANSFER_METHOD_DENIED');
  return structuredClone(a);
}
export async function readBounded(response) {
  assert(!response.url || response.url === RESOURCE_URL, 'RESPONSE_REDIRECTED');
  const chunks = []; let size = 0;
  const reader = response.body?.getReader();
  assert(reader, 'RESPONSE_BODY_MISSING');
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 512 * 1024) { await reader.cancel(); throw new Error('RESPONSE_EXCEEDS_512_KIB'); }
      chunks.push(Buffer.from(value));
    }
  } finally { reader.releaseLock(); }
  return Buffer.concat(chunks);
}
function decodeHeader(value, label) {
  assert(typeof value === 'string' && value.length > 0 && value.length <= 16384, label + '_HEADER_MISSING_OR_TOO_LARGE');
  try { return JSON.parse(Buffer.from(value, 'base64').toString('utf8')); }
  catch { throw new Error(label + '_HEADER_INVALID'); }
}
/**
 * A single paid HTTP attempt, at a fixed resource and amount.
 * The injected signer is called only AFTER all quote checks and durable journal.begin.
 * No private key, environment wallet, generic URL or automatic paid retry exists here.
 */
export function createFixedBriefClient({ payer, signAuthorization, journal, fetchImpl = fetch, now = () => Date.now() }) {
  assert(/^0x[0-9a-fA-F]{40}$/.test(payer), 'PINNED_PAYER_REQUIRED');
  assert(typeof signAuthorization === 'function' && journal?.runExclusive && journal?.begin && journal?.record, 'SIGNER_AND_DURABLE_JOURNAL_REQUIRED');
  let used = false;
  return {
    async fetchBrief() {
      assert(!used, 'CLIENT_ALREADY_USED_NO_RETRY');
      return journal.runExclusive(async () => {
        assert(!used && !(await journal.hasAttempt()), 'EXISTING_ATTEMPT_RECONCILE_INSTEAD');
        const first = await fetchImpl(RESOURCE_URL, { redirect: 'error', signal: AbortSignal.timeout(25000), headers: { Accept: 'application/json' } });
        assert(first.status === 402, first.status === 200 ? 'UNPAID_RESPONSE_DOES_NOT_ESTABLISH_PAID_CALL' : 'NO_HEALTHY_402_QUOTE');
        const q = decodeHeader(first.headers.get('payment-required'), 'PAYMENT_REQUIRED');
        const quote = validateQuote(q);
        await first.body?.cancel(); // Unpaid challenge is inspected, not consumed as goods.
        const quotedAt = now();
        const ts = Math.floor(quotedAt / 1000);
        const authorization = {
          from: payer, to: PAY_TO, value: '10000', validAfter: '0',
          validBefore: String(ts + Math.min(180, quote.maxTimeoutSeconds)),
          nonce: '0x' + randomBytes(32).toString('hex'),
        };
        const requestId = randomUUID();
        const intent = { resourceUrl: RESOURCE_URL, requestId, authorization, quote, quotedAt: new Date(quotedAt).toISOString() };
        // This marker remains even if signing fails or the process dies. No new nonce on retry.
        await journal.begin(intent); used = true;
        try {
          const signature = await signAuthorization({
            authorization: structuredClone(authorization), domain: structuredClone(DOMAIN),
            types: structuredClone(TYPES), primaryType: 'TransferWithAuthorization',
            quote: structuredClone(quote), resourceUrl: RESOURCE_URL, requestId,
          });
          assert(/^0x[0-9a-fA-F]{130}$/.test(signature), 'SIGNATURE_SHAPE_INVALID');
          const recovered = await recoverTypedDataAddress({ domain: DOMAIN, types: TYPES, primaryType: 'TransferWithAuthorization', message: authorization, signature });
          assert(same(recovered, payer), 'SIGNATURE_NOT_FROM_PINNED_PAYER');
          assert(now() - quotedAt <= 30000 && Number(authorization.validBefore) > Math.floor(now()/1000) + 10, 'SIGNATURE_OR_QUOTE_STALE');
          const payload = { x402Version: 2, resource: q.resource, accepted: quote, payload: { signature, authorization } };
          await journal.record('signed', { payload });
          await journal.record('dispatching', { at: new Date(now()).toISOString() });
          const paid = await fetchImpl(RESOURCE_URL, {
            redirect: 'error', signal: AbortSignal.timeout(30000),
            headers: { Accept: 'application/json', 'PAYMENT-SIGNATURE': Buffer.from(JSON.stringify(payload)).toString('base64') },
          });
          // Preserve a receipt header even if reading the body later resets or exceeds the bound.
          await journal.record('response-headers', { status: paid.status, headers: Object.fromEntries(paid.headers), at: new Date(now()).toISOString() });
          const bytes = await readBounded(paid);
          // Captured privately before interpreting success, goods or the settlement header.
          await journal.record('response', { status: paid.status, headers: Object.fromEntries(paid.headers), bodyBase64: bytes.toString('base64'), bodySha256: hash(bytes) });
          assert(paid.status === 200, 'PAID_HTTP_FAILURE_RECONCILE_NO_RETRY');
          const receipt = decodeHeader(paid.headers.get('payment-response'), 'PAYMENT_RESPONSE');
          assert(receipt.success === true && receipt.network === 'eip155:8453' && /^0x[0-9a-fA-F]{64}$/.test(receipt.transaction), 'SETTLEMENT_RECEIPT_UNCONFIRMED');
          assert(!receipt.payer || same(receipt.payer, payer), 'RECEIPT_PAYER_CHANGED');
          let body;
          try { body = JSON.parse(bytes.toString('utf8')); } catch { throw new Error('PAID_JSON_INVALID_NO_RETRY'); }
          const result = {
            body,
            evidence: {
              resourceUrl: RESOURCE_URL, fetchedAt: new Date(now()).toISOString(), bodySha256: hash(bytes),
              transaction: receipt.transaction, chainId: 8453, token: USDC, amountAtomic: '10000', payer, payTo: PAY_TO,
              settlementStatus: 'merchant_reported_not_independently_verified',
              binding: 'Local SHA-256 binds saved response bytes to this locally recorded transaction; it is not a merchant signature or independent proof of delivery.',
            },
          };
          await journal.record('complete', { evidence: result.evidence });
          return result;
        } catch (error) {
          // Failure can follow settlement. Preserve the journal; do not sign or dispatch again.
          await journal.record('stopped', { code: error.message, at: new Date(now()).toISOString() });
          throw error;
        }
      });
    },
  };
}
