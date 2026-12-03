// Read-only lookups against public data sources. Nothing here changes any state.
export class ChainData {
  static CHAINS = {
    ethereum: { id: 1, llama: 'ethereum' },
    bsc: { id: 56, llama: 'bsc' },
    polygon: { id: 137, llama: 'polygon' },
    arbitrum: { id: 42161, llama: 'arbitrum' },
    base: { id: 8453, llama: 'base' },
    optimism: { id: 10, llama: 'optimism' },
  };

  static ADDRESS = /^0x[a-fA-F0-9]{40}$/;
  static SLUG = /^[a-z0-9][a-z0-9.-]{0,60}$/;

  static chainNames() {
    return Object.keys(ChainData.CHAINS);
  }

  static refuse(reason) {
    return { ok: false, reason };
  }

  static check(chain, address) {
    if (!Object.hasOwn(ChainData.CHAINS, chain)) {
      return `Unsupported chain. Use one of: ${ChainData.chainNames().join(', ')}.`;
    }
    if (!ChainData.ADDRESS.test(String(address))) {
      return 'The address must be a full 0x contract address (42 characters).';
    }
    return '';
  }

  static async getJson(url) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
      if (!response.ok) {
        return { error: `The data source answered HTTP ${response.status}.` };
      }
      return { data: await response.json() };
    } catch (error) {
      return { error: 'Could not reach the data source (network error or timeout).' };
    }
  }

  static clean(text) {
    return String(text ?? '').replace(/[^\p{L}\p{N} ._$-]/gu, '').slice(0, 40);
  }

  static flag(value) {
    if (value === undefined || value === null || value === '') {
      return null;
    }
    return value === '1';
  }

  static percent(value) {
    if (value === undefined || value === null || value === '') {
      return null;
    }
    const number = Number(value) * 100;
    return Number.isFinite(number) ? Math.round(number * 100) / 100 : null;
  }

  static async tokenSecurity(args) {
    const problem = ChainData.check(args.chain, args.address);
    if (problem) {
      return ChainData.refuse(problem);
    }
    const address = String(args.address).toLowerCase();
    const chain = ChainData.CHAINS[args.chain];
    const url = `https://api.gopluslabs.io/api/v1/token_security/${chain.id}?contract_addresses=${address}`;
    const reply = await ChainData.getJson(url);
    if (reply.error) {
      return ChainData.refuse(reply.error);
    }
    const d = reply.data?.result?.[address];
    if (!d) {
      return ChainData.refuse('The data source has no security data for this address on this chain.');
    }
    const f = ChainData.flag;
    const topTen = (d.holders || []).slice(0, 10).reduce((sum, h) => sum + (Number(h.percent) || 0), 0);
    const facts = {
      openSource: f(d.is_open_source),
      proxyContract: f(d.is_proxy),
      mintable: f(d.is_mintable),
      honeypot: f(d.is_honeypot),
      hiddenOwner: f(d.hidden_owner),
      ownerCanTakeBackOwnership: f(d.can_take_back_ownership),
      selfDestruct: f(d.selfdestruct),
      transferPausable: f(d.transfer_pausable),
      blacklistFunction: f(d.is_blacklisted),
      tradingCooldown: f(d.trading_cooldown),
      slippageModifiable: f(d.slippage_modifiable),
      cannotBuy: f(d.cannot_buy),
      buyTaxPercent: ChainData.percent(d.buy_tax),
      sellTaxPercent: ChainData.percent(d.sell_tax),
      holderCount: Number(d.holder_count) || null,
      topTenHoldersPercentOfSupply: Math.round(topTen * 10000) / 100,
      creatorPercentOfSupply: ChainData.percent(d.creator_percent),
      ownerPercentOfSupply: ChainData.percent(d.owner_percent),
      listedOnDex: f(d.is_in_dex),
    };
    const flags = [];
    const rules = [
      ['honeypot', 'Flagged as a honeypot: buyers may be unable to sell.'],
      ['cannotBuy', 'Flagged as not buyable.'],
      ['hiddenOwner', 'Has a hidden owner.'],
      ['ownerCanTakeBackOwnership', 'The owner can take back ownership.'],
      ['selfDestruct', 'The contract can self-destruct.'],
      ['transferPausable', 'Transfers can be paused.'],
      ['blacklistFunction', 'Has a blacklist function.'],
      ['mintable', 'New tokens can be minted.'],
      ['slippageModifiable', 'Slippage or tax can be modified by the owner.'],
      ['proxyContract', 'Upgradeable proxy contract: the logic can change.'],
    ];
    for (const [key, text] of rules) {
      if (facts[key] === true) {
        flags.push(text);
      }
    }
    if (facts.openSource === false) {
      flags.push('The contract source is not verified as open source.');
    }
    if (facts.sellTaxPercent !== null && facts.sellTaxPercent >= 10) {
      flags.push(`Sell tax is ${facts.sellTaxPercent}%.`);
    }
    if (facts.buyTaxPercent !== null && facts.buyTaxPercent >= 10) {
      flags.push(`Buy tax is ${facts.buyTaxPercent}%.`);
    }
    return {
      ok: true,
      source: 'GoPlus Security API',
      chain: args.chain,
      address,
      token: { name: ChainData.clean(d.token_name), symbol: ChainData.clean(d.token_symbol) },
      facts,
      flags,
      note: 'Flags are facts reported by the data source, not a verdict. Top holders may include exchanges and contracts. A clean result does not prove a token is safe.',
    };
  }

  static async tokenPrice(args) {
    const problem = ChainData.check(args.chain, args.address);
    if (problem) {
      return ChainData.refuse(problem);
    }
    const key = `${ChainData.CHAINS[args.chain].llama}:${args.address}`;
    const reply = await ChainData.getJson(`https://coins.llama.fi/prices/current/${key}`);
    if (reply.error) {
      return ChainData.refuse(reply.error);
    }
    const coin = Object.values(reply.data?.coins || {})[0];
    if (!coin || typeof coin.price !== 'number') {
      return ChainData.refuse('The data source has no price for this token.');
    }
    return {
      ok: true,
      source: 'DefiLlama Coins API',
      chain: args.chain,
      address: String(args.address).toLowerCase(),
      symbol: ChainData.clean(coin.symbol),
      priceUsd: coin.price,
      confidence: coin.confidence ?? null,
      priceTime: coin.timestamp ? new Date(coin.timestamp * 1000).toISOString() : null,
    };
  }

  static async protocolTvl(args) {
    const slug = String(args.slug || '').toLowerCase();
    if (!ChainData.SLUG.test(slug)) {
      return ChainData.refuse('The protocol slug must be lowercase letters, digits, dots or hyphens, such as aave.');
    }
    const reply = await ChainData.getJson(`https://api.llama.fi/tvl/${slug}`);
    if (reply.error) {
      return ChainData.refuse(reply.error);
    }
    if (typeof reply.data !== 'number') {
      return ChainData.refuse('The data source does not know this protocol slug.');
    }
    return { ok: true, source: 'DefiLlama', protocol: slug, tvlUsd: reply.data };
  }
}
