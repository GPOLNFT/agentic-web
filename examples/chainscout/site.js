// Mounts the assistant in the page. The page keeps working if the assistant fails to boot.
export class AssistantMount {
  static GREETING = 'I can check a token contract for risk flags, read its current price and look up DeFi protocol TVL. Give me a chain and a full contract address. I only read public data and never give investment advice.';

  static async start() {
    const status = document.querySelector('#assistant-status');
    const siteBase = new URL('./', import.meta.url).href;
    try {
      const { boot } = await import('./runtime/index.js');
      const booted = await boot('#agent-app', {
        originUrl: siteBase,
        sandboxWorkerUrl: new URL('runtime/sandbox-worker.js', siteBase).href,
      });
      const needsKey = !booted.engine.mockLLM
        && (!booted.engine.byokKey || booted.engine.byokKey === 'demo');
      status.textContent = needsKey
        ? 'The assistant needs your AI provider key. Add it in AI model settings below.'
        : 'Assistant connected to this page.';
      if (!needsKey) {
        AssistantMount.greet();
      }
      return booted.engine;
    } catch (error) {
      status.textContent = 'The assistant could not load. You can still read the page.';
      console.error('Assistant startup failed', error);
      return null;
    }
  }

  static greet() {
    const first = document.querySelector('#ns-msgs .ns-msg.bot');
    if (first) {
      first.textContent = AssistantMount.GREETING;
    }
  }
}

if (typeof window !== 'undefined') {
  await AssistantMount.start();
}
