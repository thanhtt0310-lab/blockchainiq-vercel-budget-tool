// Entirely invented test data. Not a bought response and not live market information.
export const NOW = Date.parse('2026-12-02T00:00:00Z');
export function syntheticBrief() {
  return {
    source: 'Blockchain IQ', disclaimer: 'Synthetic test fixture; not market information.', terms: 'https://www.blockchainiq.co/terms',
    data: {
      asOf: '2026-12-01T23:45:00Z',
      coins: ['btc','eth','sol','xrp'].map((symbol,i) => ({ coinId: 'test-'+symbol, symbol, price: i+10, change24h: null, change7d: 2, change30d: -1, marketCapRank: i+1, priceSource: 'biq' })),
      events: [{ date: '2026-12-02', time: null, title: 'Invented test event', category: 'Macro', importance: 1 }],
      flags: [],
    },
  };
}
export function syntheticEvidence() {
  return { resourceUrl: 'https://www.blockchainiq.co/api/x402/v1/brief', fetchedAt: new Date(NOW).toISOString(), bodySha256: 'a'.repeat(64), transaction: '0x'+'b'.repeat(64), chainId:8453, amountAtomic:'10000', settlementStatus:'synthetic_test_only' };
}
