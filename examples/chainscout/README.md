# ChainScout

A read-only open agentic website for the Open Agentic Web Challenge. An assistant in the visitor's browser checks token contract security flags (GoPlus Security API), current token prices and DeFi protocol TVL (DefiLlama).

- Two agents: `chainscout_assistant` (front) and `token_security_analyst`.
- Three read actions: `get_token_security`, `get_token_price`, `get_protocol_tvl`. No action changes state, so none needs a confirmation.
- The visitor brings their own LLM key in AI model settings. The site pays nothing and stores no key.
- The assistant sends the visitor's messages and the data it reads to the LLM provider the visitor picks.
- Network URL: the site folder plus `chainscout`. Other agent sites that call it get no site tools.
- Limits: static hosting with the skill's patched copy of nsdeploy's runtime; the network file, including instructions, is public; data sources may rate-limit or change.
- Not financial advice.

## Build

From the repository root, `vercel.json` copies `skills/agentify-website/runtime` into this folder and runs `skills/agentify-website/scripts/build_network.mjs` to write `chainscout.network.json`, `agent-mcp.json`, `bridge/` and `.well-known/`.

Locally: `cp -R skills/agentify-website/runtime examples/chainscout/runtime`, then `node skills/agentify-website/scripts/build_network.mjs examples/chainscout/chainscout.hocon --manifest examples/chainscout/agent-manifest.json`, then `node skills/agentify-website/scripts/serve_site.mjs examples/chainscout --port 8080`.
