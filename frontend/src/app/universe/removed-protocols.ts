/**
 * Protocols permanently removed from Bitcoin Universe (prompts AGENTS.md,
 * 2026-12-18). The explorer must not list, link, badge or serve them, even
 * while an older overlay registry still names them.
 */
export const REMOVED_PROTOCOL_IDS: ReadonlySet<string> = new Set(['anima', 'patina', 'tandem']);

export function isRemovedProtocol(id: string | null | undefined): boolean {
  return typeof id === 'string' && REMOVED_PROTOCOL_IDS.has(id.toLowerCase());
}

/** A registry or source list without removed protocols; rows that only serve removed protocols are dropped. */
export function withoutRemovedProtocols<T extends { id?: string; protocols?: string[] }>(rows: readonly T[]): T[] {
  return rows
    .filter(row => !isRemovedProtocol(row.id))
    .map(row => Array.isArray(row.protocols) ? { ...row, protocols: row.protocols.filter(id => !isRemovedProtocol(id)) } : row)
    .filter(row => !Array.isArray(row.protocols) || row.protocols.length > 0);
}
