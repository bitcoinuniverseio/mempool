/** Copy-ready setup for the places people use AI, pointed at the public MCP endpoint. */
export const MCP_URL = 'https://explorer.bitcoinuniverse.io/api/v1/data/mcp/rpc';

export interface AgentClient {
  readonly id: string;
  readonly label: string;
  readonly steps: readonly string[];
  readonly code: string;
}

export function agentClients(url: string): AgentClient[] {
  return [
    {
      id: 'claude',
      label: 'Claude',
      steps: [$localize`:@@mempool.agents.claude-1:Open Settings, then Connectors.`, $localize`:@@mempool.agents.claude-2:Choose Add custom connector.`, $localize`:@@mempool.agents.claude-3:Paste this address.`],
      code: url,
    },
    {
      id: 'desktop',
      label: 'Claude Desktop',
      steps: [$localize`:@@mempool.agents.desktop-1:Open Settings, then Developer, then Edit Config.`, $localize`:@@mempool.agents.desktop-2:Paste this and restart Claude.`],
      code: JSON.stringify({ mcpServers: { 'universe-explorer': { command: 'npx', args: ['-y', 'mcp-remote', url] } } }, null, 2),
    },
    {
      id: 'cursor',
      label: 'Cursor',
      steps: [$localize`:@@mempool.agents.cursor-1:Open Settings, then MCP.`, $localize`:@@mempool.agents.cursor-2:Add a server and paste this.`],
      code: JSON.stringify({ mcpServers: { 'universe-explorer': { url } } }, null, 2),
    },
    {
      id: 'curl',
      label: 'curl',
      steps: [$localize`:@@mempool.agents.curl-1:Run this in a terminal.`],
      code: `curl -sS -X POST "${url}" \\\n  -H "Content-Type: application/json" \\\n  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'`,
    },
  ];
}

/** The first sentence of a tool description, enough to know what it does. */
export function firstSentence(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  const end = clean.search(/[.!?](\s|$)/);
  return end > 0 ? clean.slice(0, end + 1) : clean;
}

/** Plain words for the tools the server is known to offer; anything new falls back to its own first sentence. */
const PLAIN_TOOLS: Record<string, string> = {
  data_catalog: $localize`:@@mempool.agents.tool-catalog:Lists the live data it can answer from.`,
  data_query: $localize`:@@mempool.agents.tool-query:Answers a question with live chain data.`,
};

export function toolSummary(name: string, description: string): string {
  return PLAIN_TOOLS[name] ?? firstSentence(description);
}
