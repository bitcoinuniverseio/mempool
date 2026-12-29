import { UniverseLiveEnvelope } from '@app/universe/universe-websocket.service';
import { LiveEntry } from './live-buffer';

/**
 * What the live page draws, read from the buffer and nowhere else.
 *
 * A value the stream did not carry stays null, so the page leaves it out
 * instead of showing a zero nobody reported.
 */

export const HEARTBEAT_MS = 120_000;

const WHOLE_NUMBER = /^(0|[1-9]\d{0,15})$/;

export interface LiveBeat {
  /** Position across the strip, 0 being the oldest edge and 100 now. */
  readonly left: number;
  readonly block: boolean;
}

export interface LiveLane {
  readonly chain: string;
  readonly height: number | null;
  readonly waiting: number | null;
  readonly lastReceivedAt: number | null;
  readonly beats: readonly LiveBeat[];
}

export interface LiveStory {
  readonly key: string;
  readonly chain: string;
  readonly kind: 'tip' | 'block' | 'reorg' | 'waiting' | 'activity';
  readonly at: number;
  /** A height for the block kinds, a count for the others. */
  readonly value: number;
}

function field(value: unknown, ...path: string[]): unknown {
  return path.reduce<unknown>((at, key) =>
    at !== null && typeof at === 'object' ? (at as Record<string, unknown>)[key] : undefined, value);
}

function whole(value: unknown): number | null {
  if (typeof value !== 'string' || !WHOLE_NUMBER.test(value)) { return null; }
  const number = Number(value);
  return Number.isSafeInteger(number) ? number : null;
}

export function tipHeight(envelope: UniverseLiveEnvelope): number | null {
  return whole(field(envelope.data, 'tip', 'heightAtomic'))
    ?? whole(field(envelope.data, 'snapshot', 'tip', 'heightAtomic'));
}

/** Payments waiting for a block, only when the source calls the read complete. */
export function waitingCount(envelope: UniverseLiveEnvelope): number | null {
  if (envelope.completeness !== 'complete') { return null; }
  if (envelope.channel === 'mempool-snapshot') {
    return whole(field(envelope.data, 'snapshot', 'transactionCountAtomic'));
  }
  if (envelope.channel !== 'candidate-buckets') { return null; }
  const buckets = field(envelope.data, 'buckets');
  if (!Array.isArray(buckets)) { return null; }
  let total = 0;
  for (const bucket of buckets) {
    const count = whole(field(bucket, 'txCountAtomic'));
    if (count === null) { return null; }
    total += count;
  }
  return total;
}

function listLength(envelope: UniverseLiveEnvelope, key: string): number {
  const list = field(envelope.data, key);
  return Array.isArray(list) ? list.length : 0;
}

/**
 * The arrivals worth telling a person about, newest first. Most of what the
 * stream sends repeats what it said a moment ago; only a change is a story.
 */
export function stories(entries: readonly LiveEntry[]): readonly LiveStory[] {
  const heights = new Map<string, number>();
  const waiting = new Map<string, number>();
  const told: LiveStory[] = [];

  for (const { envelope, receivedAt } of entries) {
    const { chain, channel } = envelope;
    const tell = (kind: LiveStory['kind'], value: number): void => {
      told.push({ key: `${chain}/${envelope.snapshotId}/${channel}/${envelope.sequenceAtomic}/${kind}`, chain, kind, at: receivedAt, value });
    };

    const height = tipHeight(envelope);
    const known = heights.get(chain);
    if (height !== null && (known === undefined || height > known)) {
      heights.set(chain, height);
      tell(known === undefined ? 'tip' : 'block', height);
    }

    const reorged = channel === 'block-assets' ? listLength(envelope, 'reorged') : 0;
    if (reorged) { tell('reorg', reorged); }

    const count = waitingCount(envelope);
    if (count !== null && count !== waiting.get(chain)) {
      waiting.set(chain, count);
      tell('waiting', count);
    }

    const actions = channel === 'confirmed-protocol-activity' ? listLength(envelope, 'actions') : 0;
    if (actions) { tell('activity', actions); }
  }

  return told.reverse();
}

export function lane(chain: string, entries: readonly LiveEntry[], now: number): LiveLane {
  let height: number | null = null;
  let waiting: number | null = null;
  let lastReceivedAt: number | null = null;
  const beats = new Map<number, LiveBeat>();

  for (const { envelope, receivedAt } of entries) {
    if (envelope.chain !== chain) { continue; }
    lastReceivedAt = receivedAt;

    const tip = tipHeight(envelope);
    const block = tip !== null && height !== null && tip > height;
    if (tip !== null && (height === null || tip > height)) { height = tip; }
    waiting = waitingCount(envelope) ?? waiting;

    const age = now - receivedAt;
    if (age > HEARTBEAT_MS) { continue; }
    // One mark per second: a burst of channels is one heartbeat.
    const second = Math.round(receivedAt / 1000);
    beats.set(second, {
      left: Math.min(100, Math.max(0, 100 - (age / HEARTBEAT_MS) * 100)),
      block: block || (beats.get(second)?.block ?? false),
    });
  }

  return { chain, height, waiting, lastReceivedAt, beats: [...beats.values()] };
}
