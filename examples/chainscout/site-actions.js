// Registers the read-only ChainScout actions. Each becomes a website_<name> tool.
// The runtime accepts only a small JSON Schema subset (no pattern), so ChainData checks the format.
import { ChainData } from './js/chain-data.js';

class SiteActions {
  static registerActions(actions) {
    actions.register(SiteActions.securityAction());
    actions.register(SiteActions.priceAction());
    actions.register(SiteActions.tvlAction());
  }

  static tokenSchema() {
    return {
      type: 'object',
      additionalProperties: false,
      required: ['chain', 'address'],
      properties: {
        chain: {
          type: 'string',
          enum: ChainData.chainNames(),
          description: 'The chain the token lives on.',
        },
        address: {
          type: 'string',
          minLength: 42,
          maxLength: 42,
          description: 'The full 0x token contract address, 42 characters.',
        },
      },
    };
  }

  static securityAction() {
    return {
      name: 'get_token_security',
      description: 'Read public contract security data for one token: honeypot, hidden owner, mint, proxy, pause, blacklist and tax flags, holder concentration and whether the source is verified. Needs a chain and a full 0x address. Reads only and changes nothing. Returns ok false with a reason when the source has no data.',
      effect: 'read',
      inputSchema: SiteActions.tokenSchema(),
      execute: ChainData.tokenSecurity,
    };
  }

  static priceAction() {
    return {
      name: 'get_token_price',
      description: 'Read the current USD price of one token with the source confidence and price time. Needs a chain and a full 0x address. Reads only and changes nothing. Returns ok false with a reason when the source has no price.',
      effect: 'read',
      inputSchema: SiteActions.tokenSchema(),
      execute: ChainData.tokenPrice,
    };
  }

  static tvlAction() {
    return {
      name: 'get_protocol_tvl',
      description: 'Read the current total value locked in USD for one DeFi protocol, by its DefiLlama slug such as aave or uniswap. Reads only and changes nothing. Returns ok false with a reason when the slug is unknown.',
      effect: 'read',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['slug'],
        properties: {
          slug: {
            type: 'string',
            minLength: 1,
            maxLength: 61,
            description: 'The protocol slug on DefiLlama, such as aave.',
          },
        },
      },
      execute: ChainData.protocolTvl,
    };
  }
}

export const registerActions = SiteActions.registerActions;
