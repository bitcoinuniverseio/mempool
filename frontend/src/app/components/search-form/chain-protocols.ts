import { matchProtocols } from '@app/universe/universe-identifier';
import { shownProtocolName } from '@app/universe/protocol-names';
import { ExplorerChain, ExplorerProtocolDefinition } from '@app/universe/universe.types';

/**
 * Protocols of the chain on screen that fit the typed name. The search service
 * knows one spelling of each name; the list in the browser also knows the name
 * people read on the page.
 */
export function chainProtocolMatches(text: string, chain: ExplorerChain, protocols: readonly ExplorerProtocolDefinition[]): { universeRoute: string[]; kind: string; kindLabel: string; label: string; verified: boolean }[] {
  const own = protocols.filter((protocol) => protocol.chain === chain);
  return matchProtocols(text, own).map(({ value }) => ({
    universeRoute: [`/${chain}/protocols/${value}`],
    kind: 'protocol',
    kindLabel: `${chain} protocol`,
    label: shownProtocolName(value, own.find((protocol) => protocol.id === value)?.displayName ?? value),
    verified: false,
  }));
}
