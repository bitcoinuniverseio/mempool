/**
 * The registry still sends the first name of this protocol. The product and its
 * guides call it Zordinals, so that is what people read here. Ids, routes and
 * search keep the old spelling.
 */
const SHOWN: Readonly<Record<string, string>> = { zerdinals: 'Zordinals', 'universe-zerdinals': 'Zordinals' };

export function shownProtocolName(id: string, name: string): string {
  return SHOWN[id.toLowerCase()] ?? name;
}

/** Registry rows with the name people know. */
export function withShownNames<T extends { id: string; displayName?: string; shortName?: string }>(rows: readonly T[]): T[] {
  return rows.map((row) => {
    const name = SHOWN[row.id?.toLowerCase()];
    return name ? { ...row, displayName: name, shortName: name } : row;
  });
}
