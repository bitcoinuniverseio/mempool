import { describe, expect, it } from 'vitest';
import { MCP_URL, agentClients, firstSentence } from './agent-clients';

describe('agentClients', () => {
  it('points every client at the same endpoint', () => {
    const clients = agentClients(MCP_URL);
    expect(clients.map(c => c.id)).toEqual(['claude', 'desktop', 'cursor', 'curl']);
    for (const c of clients) expect(c.code).toContain(MCP_URL);
    expect(JSON.parse(clients[1].code).mcpServers['universe-explorer'].args).toEqual(['-y', 'mcp-remote', MCP_URL]);
    expect(JSON.parse(clients[2].code).mcpServers['universe-explorer'].url).toBe(MCP_URL);
  });

  it('keeps only the first sentence of a description', () => {
    expect(firstSentence('Lists datasets. Use it first.')).toBe('Lists datasets.');
    expect(firstSentence('  No full stop here ')).toBe('No full stop here');
  });
});
