import { z } from 'zod';
const nullable = z.number().finite().nullable();
const Brief = z.object({
  source: z.string(), disclaimer: z.string(), terms: z.string().url(),
  data: z.object({
    asOf: z.string().datetime({ offset: true }),
    coins: z.array(z.object({
      coinId: z.string(), symbol: z.string(), price: nullable,
      change24h: nullable, change7d: nullable, change30d: nullable,
      marketCapRank: nullable, priceSource: z.string(),
    }).passthrough()).max(100),
    events: z.array(z.object({
      date: z.string(), time: z.string().nullable(), title: z.string(), category: z.string(), importance: z.number(),
    }).passthrough()).max(1000),
    flags: z.array(z.string()).max(1000),
  }).passthrough(),
}).passthrough();
export function buildFactCard(raw, evidence, { maxAgeMinutes = 120, now = Date.now() } = {}) {
  const body = Brief.parse(raw);
  if (body.source !== 'Blockchain IQ') throw new Error('UNEXPECTED_DATA_SOURCE');
  const ageMinutes = Math.round((now - Date.parse(body.data.asOf)) / 60000);
  const expected = ['btc', 'eth', 'sol', 'xrp'];
  const coins = body.data.coins.map(coin => ({
    ...coin,
    missingFigures: ['price', 'change24h', 'change7d', 'change30d', 'marketCapRank'].filter(k => coin[k] === null),
  }));
  const symbols = coins.map(c => c.symbol.toLowerCase());
  const warnings = [];
  if (ageMinutes > maxAgeMinutes) warnings.push('Brief asOf exceeds the caller age limit; individual price timestamps are not supplied.');
  if (ageMinutes < -2) warnings.push('Brief timestamp is in the future relative to this client clock.');
  for (const symbol of expected) if (!symbols.includes(symbol)) warnings.push('Missing expected coin: ' + symbol.toUpperCase());
  if (new Set(symbols).size !== symbols.length) warnings.push('Duplicate coin symbols in source response.');
  for (const c of coins) {
    if (c.missingFigures.length) warnings.push(c.symbol.toUpperCase() + ': missing ' + c.missingFigures.join(', ') + '; nulls are retained.');
    if (c.priceSource !== 'biq') warnings.push(c.symbol.toUpperCase() + ': unexpected priceSource ' + c.priceSource);
  }
  return {
    title: 'EvidenceBrief — inspect the evidence before using the numbers',
    source: body.source, disclaimer: body.disclaimer, terms: body.terms,
    asOf: body.data.asOf, fetchedAt: evidence.fetchedAt, ageMinutes,
    quality: { state: warnings.length ? 'review' : 'within_declared_checks', warnings, scope: 'Structural completeness and a brief-level timestamp check, not an independent audit of market data.' },
    coins, calendar: { timezone: 'as provided; individual events have no timezone field', documentedTimeBasis: 'The public API catalogue describes event.time as ET (US Eastern); no UTC conversion is performed.', timezoneSource: 'https://www.blockchainiq.co/api/x402/v1', events: body.data.events },
    publisherFlags: body.data.flags,
    evidence,
    use: 'Research context only. No buy, sell, trade, price forecast or return recommendation is generated.',
  };
}
