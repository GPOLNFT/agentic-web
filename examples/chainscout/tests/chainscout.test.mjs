import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ActionRegistry, validateData } from '../runtime/actions.js';
import { registerActions } from '../site-actions.js';
import { ChainData } from '../js/chain-data.js';

const USDT = '0xdAC17F958D2ee523a2206206994597C13D831ec7';
const realFetch = globalThis.fetch;

function mockFetch(handler) {
  globalThis.fetch = async (url) => handler(String(url));
}
function json(body, status = 200) {
  return { ok: status < 400, status, json: async () => body };
}
test.afterEach(() => { globalThis.fetch = realFetch; });

function register() {
  const registry = new ActionRegistry();
  const scope = { base: 'http://localhost/', network: 'chainscout' };
  registerActions({ register: (definition) => registry.register(scope, definition) });
  return registry;
}

test('the runtime accepts all three actions and they only read', () => {
  const registry = register();
  const names = [...registry.entries.values()].map((entry) => entry.name).sort();
  assert.deepEqual(names, ['get_protocol_tvl', 'get_token_price', 'get_token_security']);
  for (const entry of registry.entries.values()) {
    assert.equal(entry.effect, 'read');
  }
});

test('action schemas reject an unknown chain and extra fields', () => {
  const entry = [...register().entries.values()].find((e) => e.name === 'get_token_security');
  assert.doesNotThrow(() => validateData(entry.inputSchema, { chain: 'ethereum', address: USDT }));
  assert.throws(() => validateData(entry.inputSchema, { chain: 'solana', address: USDT }));
  assert.throws(() => validateData(entry.inputSchema, { chain: 'ethereum', address: USDT, extra: 1 }));
  assert.throws(() => validateData(entry.inputSchema, { chain: 'ethereum', address: '0x1' }));
});

test('security lookup refuses bad input without calling the network', async () => {
  let calls = 0;
  mockFetch(() => { calls += 1; return json({}); });
  const badChain = await ChainData.tokenSecurity({ chain: 'solana', address: USDT });
  const badAddress = await ChainData.tokenSecurity({ chain: 'ethereum', address: '0xabc' });
  assert.equal(badChain.ok, false);
  assert.equal(badAddress.ok, false);
  assert.equal(calls, 0);
});

test('security lookup reports flags and facts from the source', async () => {
  mockFetch((url) => {
    assert.match(url, /token_security\/1\?contract_addresses=0xdac17f958d2ee523a2206206994597c13d831ec7$/);
    return json({ result: { [USDT.toLowerCase()]: {
      token_name: 'Evil <script>alert(1)</script> Token', token_symbol: 'EVL',
      is_honeypot: '1', is_mintable: '1', is_open_source: '0', hidden_owner: '0',
      sell_tax: '0.25', buy_tax: '0', holder_count: '1200',
      holders: [{ percent: '0.4' }, { percent: '0.1' }],
    } } });
  });
  const result = await ChainData.tokenSecurity({ chain: 'ethereum', address: USDT });
  assert.equal(result.ok, true);
  assert.equal(result.facts.honeypot, true);
  assert.equal(result.facts.hiddenOwner, false);
  assert.equal(result.facts.sellTaxPercent, 25);
  assert.equal(result.facts.topTenHoldersPercentOfSupply, 50);
  assert.ok(result.flags.includes('Flagged as a honeypot: buyers may be unable to sell.'));
  assert.ok(result.flags.includes('The contract source is not verified as open source.'));
  assert.ok(result.flags.includes('Sell tax is 25%.'));
  assert.ok(!/[<>()]/.test(result.token.name));
});

test('a source with no data gives a reason, not a clean result', async () => {
  mockFetch(() => json({ result: {} }));
  const result = await ChainData.tokenSecurity({ chain: 'bsc', address: USDT });
  assert.equal(result.ok, false);
  assert.match(result.reason, /no security data/);
});

test('price lookup returns the price with confidence and time', async () => {
  mockFetch((url) => {
    assert.match(url, /prices\/current\/ethereum:0x/);
    return json({ coins: { [`ethereum:${USDT}`]: { price: 1.0, symbol: 'USDT', confidence: 0.99, timestamp: 1796000000 } } });
  });
  const result = await ChainData.tokenPrice({ chain: 'ethereum', address: USDT });
  assert.equal(result.ok, true);
  assert.equal(result.priceUsd, 1);
  assert.equal(result.confidence, 0.99);
  assert.match(result.priceTime, /^20\d\d-/);
});

test('TVL lookup accepts a number and refuses an unknown slug', async () => {
  mockFetch((url) => (url.endsWith('/aave') ? json(123456789.5) : json({ message: 'not found' })));
  const good = await ChainData.protocolTvl({ slug: 'AAVE' });
  assert.deepEqual(good, { ok: true, source: 'DefiLlama', protocol: 'aave', tvlUsd: 123456789.5 });
  const unknown = await ChainData.protocolTvl({ slug: 'nope' });
  assert.equal(unknown.ok, false);
  const invalid = await ChainData.protocolTvl({ slug: '../etc' });
  assert.equal(invalid.ok, false);
});

test('network failures and HTTP errors become readable refusals', async () => {
  mockFetch(() => { throw new Error('boom'); });
  const down = await ChainData.protocolTvl({ slug: 'aave' });
  assert.equal(down.ok, false);
  mockFetch(() => json({}, 429));
  const limited = await ChainData.tokenPrice({ chain: 'base', address: USDT });
  assert.equal(limited.ok, false);
  assert.match(limited.reason, /429/);
});
