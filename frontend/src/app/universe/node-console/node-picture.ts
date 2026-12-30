import { IconDefinition } from '@fortawesome/fontawesome-svg-core';
import {
  faAddressCard, faBolt, faCircleCheck, faClock, faCode, faCodeFork, faCoins, faCube, faDatabase, faExchangeAlt, faFileAlt,
  faHourglassHalf, faInfoCircle, faLayerGroup, faMicroscope, faNetworkWired, faPiggyBank, faQuestionCircle, faSearch, faTachometerAlt, faTimeline, faUserFriends,
} from '@fortawesome/free-solid-svg-icons';
import { NodeOverview, RpcMethod, RpcParam } from './node-console.types';
import { chainHealth, isReady } from './node-view';

/** What a method answers, asked the way a person would ask it. */
export interface Question { readonly text: string; readonly icon: IconDefinition; }

const QUESTIONS: Record<string, Question> = {
  getblockchaininfo: { text: $localize`:@@node.q.uptodate:Is it up to date?`, icon: faCircleCheck },
  getbestblockhash: { text: $localize`:@@node.q.newest-id:What is the newest block's ID?`, icon: faCube },
  getblockcount: { text: $localize`:@@node.q.newest:What is the newest block?`, icon: faLayerGroup },
  getblockhash: { text: $localize`:@@node.q.block-at:What is block number…?`, icon: faSearch },
  getblockheader: { text: $localize`:@@node.q.header:What does a block's header say?`, icon: faFileAlt },
  getblockstats: { text: $localize`:@@node.q.block-stats:What did a block pay in fees?`, icon: faCoins },
  getchaintips: { text: $localize`:@@node.q.tips:Are there competing blocks?`, icon: faCodeFork },
  getchaintxstats: { text: $localize`:@@node.q.txstats:How busy is Bitcoin?`, icon: faTimeline },
  getdifficulty: { text: $localize`:@@node.q.difficulty:How hard is mining?`, icon: faTachometerAlt },
  gettxout: { text: $localize`:@@node.q.txout:Is a coin still unspent?`, icon: faPiggyBank },
  getindexinfo: { text: $localize`:@@node.q.indexes:Which indexes are ready?`, icon: faDatabase },
  getmempoolinfo: { text: $localize`:@@node.q.waiting:How many payments are waiting?`, icon: faHourglassHalf },
  getmempoolentry: { text: $localize`:@@node.q.is-waiting:Is a payment still waiting?`, icon: faClock },
  estimatesmartfee: { text: $localize`:@@node.q.fee:What fee gets in on time?`, icon: faBolt },
  getnetworkinfo: { text: $localize`:@@node.q.version:What software does it run?`, icon: faInfoCircle },
  getpeerinfo: { text: $localize`:@@node.q.peers:What are its connections like?`, icon: faUserFriends },
  getconnectioncount: { text: $localize`:@@node.q.connections:How many connections?`, icon: faNetworkWired },
  getnettotals: { text: $localize`:@@node.q.traffic:How much data has moved?`, icon: faExchangeAlt },
  getmininginfo: { text: $localize`:@@node.q.mining:How strong is Bitcoin mining?`, icon: faBolt },
  decoderawtransaction: { text: $localize`:@@node.q.decode-tx:What does a raw transaction do?`, icon: faMicroscope },
  decodescript: { text: $localize`:@@node.q.decode-script:What kind of script is it?`, icon: faCode },
  validateaddress: { text: $localize`:@@node.q.address:Is an address valid?`, icon: faAddressCard },
};

/** A method the server adds later still gets a card, under the server's own words. */
export function questionFor(method: Pick<RpcMethod, 'name' | 'summary'>): Question {
  return Object.prototype.hasOwnProperty.call(QUESTIONS, method.name) ? QUESTIONS[method.name] : { text: method.summary, icon: faQuestionCircle };
}

/** Pages here that show the same thing to anyone, with no key. */
const SEEN_AT: Record<string, string> = {
  getbestblockhash: '/blocks',
  getblockhash: '/blocks',
  getblockheader: '/blocks',
  getblockstats: '/blocks',
  getchaintips: '/blocks/stale',
  getdifficulty: '/mining',
  getmininginfo: '/mining',
  estimatesmartfee: '/mempool-block/0',
  decoderawtransaction: '/tx/preview',
};

export function seenAt(method: string): string | null {
  return Object.prototype.hasOwnProperty.call(SEEN_AT, method) ? SEEN_AT[method] : null;
}

/** Matches the question on the card as well as the method's name and summary. */
export function findQuestions(methods: readonly RpcMethod[], query: string): RpcMethod[] {
  const needle = (query ?? '').trim().toLowerCase();
  return methods.filter((method) => [method.name, method.summary, questionFor(method).text]
    .some((text) => text.toLowerCase().includes(needle)));
}

export function grouped(value: number): string {
  return value.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

/** 134676186573113 reads as 134.68 T. */
export function compact(value: number): string {
  const steps: [number, string][] = [[1e15, 'P'], [1e12, 'T'], [1e9, 'G'], [1e6, 'M']];
  const step = steps.find(([size]) => value >= size);
  return step ? `${grouped(value / step[0])} ${step[1]}` : grouped(value);
}

/** "/Satoshi:31.0.0/" is how Bitcoin Core names itself on the network. */
export function software(subversion: string): string {
  const core = /^\/Satoshi:([\d.]+)[^/]*\/$/.exec(subversion);
  return core ? `Bitcoin Core ${core[1]}` : subversion.replace(/^\/|\/$/g, '');
}

/**
 * The answers the public overview already carries, by method name.
 *
 * A section that did not answer adds nothing, so its card shows no answer
 * rather than a zero.
 */
export function openAnswers(overview: NodeOverview | null): Record<string, string> {
  const answers: Record<string, string> = {};
  if (!overview) { return answers; }
  if (isReady(overview.chain)) {
    const chain = overview.chain.data;
    answers['getblockcount'] = grouped(chain.blocks);
    answers['getblockchaininfo'] = chainHealth(overview.chain).health === 'ready'
      ? $localize`:@@node.a.yes:Yes` : $localize`:@@node.a.not-yet:Not yet`;
    if (chain.difficulty !== null) { answers['getdifficulty'] = compact(chain.difficulty); }
  }
  if (isReady(overview.indexes)) {
    const ready = overview.indexes.data.filter((index) => index.synced).length;
    answers['getindexinfo'] = $localize`:@@node.a.indexes:${ready}:READY: of ${overview.indexes.data.length}:TOTAL:`;
  }
  if (isReady(overview.mempool)) { answers['getmempoolinfo'] = grouped(overview.mempool.data.transactionCount); }
  if (isReady(overview.network)) {
    answers['getnetworkinfo'] = software(overview.network.data.subversion);
    answers['getconnectioncount'] = grouped(overview.network.data.connections);
  }
  return answers;
}

/** The one line that answers the question, or null when only the full answer will do. */
export function headline(method: string, result: any): string | null {
  if (result === null || result === undefined) {
    return method === 'gettxout'
      ? $localize`:@@node.a.spent:Not unspent. It was spent or never existed.`
      : $localize`:@@node.a.nothing:Nothing found`;
  }
  if (typeof result === 'number') { return method === 'getdifficulty' ? compact(result) : grouped(result); }
  if (typeof result === 'string') { return result; }
  if (method === 'gettxout' && typeof result.value === 'number') { return $localize`:@@node.a.unspent:Unspent: ${result.value}:VALUE: BTC`; }
  if (method === 'validateaddress' && typeof result.isvalid === 'boolean') {
    return result.isvalid ? $localize`:@@node.a.valid:Valid` : $localize`:@@node.a.invalid:Not valid`;
  }
  // The node quotes BTC per 1,000 vB, everything else here is sat per vB.
  if (method === 'estimatesmartfee' && typeof result.feerate === 'number') { return `${grouped(result.feerate * 1e5)} sat/vB`; }
  if (method === 'getmempoolinfo' && typeof result.size === 'number') { return grouped(result.size); }
  if (method === 'getnetworkinfo' && typeof result.subversion === 'string') { return software(result.subversion); }
  return null;
}

/** What is wrong with one box, said without the parameter's name. */
export function boxProblem(param: RpcParam, value: string): string {
  if (!value.trim()) { return $localize`:@@node.box.needed:Fill this in`; }
  switch (param.type) {
    case 'txid':
    case 'blockhash': return $localize`:@@node.box.id:An ID is 64 characters, 0 to 9 and a to f`;
    case 'hex': return $localize`:@@node.box.hex:Only pairs of 0 to 9 and a to f`;
    case 'count': return $localize`:@@node.box.count:A whole number from 1 to ${grouped(param.max ?? 1000)}:MAX:`;
    case 'height':
    case 'index': return $localize`:@@node.box.whole:A whole number, 0 or more`;
    case 'address': return $localize`:@@node.box.address:That is not an address`;
    default: return $localize`:@@node.box.other:Check this`;
  }
}

export interface Spoke { readonly x: number; readonly y: number; readonly inbound: boolean; }

/** Most connections drawn. The number beside the picture is always the real one. */
export const MAX_SPOKES = 32;

/** Where each connection sits on a ring round the node, in a box 200 wide. */
export function spokes(outbound: number, inbound: number): Spoke[] {
  const total = Math.max(0, outbound) + Math.max(0, inbound);
  const shown = Math.min(MAX_SPOKES, total);
  const shownOut = total ? Math.round(shown * Math.max(0, outbound) / total) : 0;
  return Array.from({ length: shown }, (_, i) => {
    const angle = 2 * Math.PI * i / shown - Math.PI / 2;
    const radius = i % 2 ? 74 : 88;
    return {
      x: Math.round((100 + radius * Math.cos(angle)) * 10) / 10,
      y: Math.round((100 + radius * Math.sin(angle)) * 10) / 10,
      inbound: i >= shownOut,
    };
  });
}
