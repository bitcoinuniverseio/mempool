import { agoText, justNow } from '@app/universe/time-ago';

/**
 * Instant answers for plain questions typed into search ("fees", "latest
 * block", "how many waiting", "halving"). The answer comes from the live
 * numbers the page already has, so the reader gets it without opening a page.
 */
export interface LiveSnapshot {
  fastestFee: number | null;
  hourFee: number | null;
  economyFee: number | null;
  tipHeight: number | null;
  tipPool: string | null;
  tipTime: number | null; // unix seconds
  waiting: number | null;
  difficultyChange: number | null;
  difficultyBlocksLeft: number | null;
}

export type LiveAnswerKind = 'fee' | 'block' | 'waiting' | 'halving' | 'difficulty';

export interface LiveAnswer {
  kind: LiveAnswerKind;
  title: string;
  value: string;
  detail: string;
  route: string[];
}

const HALVING_INTERVAL = 210_000;

const RULES: { kind: LiveAnswerKind; test: RegExp }[] = [
  { kind: 'fee', test: /\b(fees?|cost|price to send|how much to send|sat\/?vb|cheap(est)?)\b/ },
  { kind: 'block', test: /\b((latest|last|newest|current|recent)\s+block|block\s+height|chain\s+tip|tip)\b/ },
  { kind: 'waiting', test: /\b(mempool|waiting|unconfirmed|pending|backlog|congest(ed|ion)?|busy)\b/ },
  { kind: 'halving', test: /\b(halving|halvening|block\s+reward|subsidy)\b/ },
  { kind: 'difficulty', test: /\b(difficulty|retarget|adjustment)\b/ },
];

export function liveAnswerKind(rawQuery: string): LiveAnswerKind | null {
  const q = (rawQuery ?? '').trim().toLowerCase().replace(/[?!.]+$/g, '');
  if (q.length < 3 || q.length > 80) {return null;}
  return RULES.find((rule) => rule.test.test(q))?.kind ?? null;
}

export function liveAnswerFor(rawQuery: string, live: LiveSnapshot, nowSeconds = Math.floor(Date.now() / 1000)): LiveAnswer | null {
  const kind = liveAnswerKind(rawQuery);
  if (!kind) {return null;}
  const n = (v: number) => v.toLocaleString('en-US');
  const rate = (v: number) => `${n(Math.round(v * 10) / 10)} sat/vB`;

  switch (kind) {
    case 'fee': {
      if (live.fastestFee == null) {return null;}
      const parts: string[] = [];
      if (live.hourFee != null) {parts.push($localize`:@@search.answer.hour:About 1 hour: ${rate(live.hourFee)}:RATE:`);}
      if (live.economyFee != null) {parts.push($localize`:@@search.answer.cheapest:Cheapest: ${rate(live.economyFee)}:RATE:`);}
      return { kind, title: $localize`:@@search.answer.fee:Fee for the next block`, value: rate(live.fastestFee), detail: parts.join(' · '), route: ['/mempool-block', '0'] };
    }
    case 'block': {
      if (live.tipHeight == null) {return null;}
      const parts: string[] = [];
      if (live.tipPool) {parts.push(live.tipPool);}
      if (live.tipTime) {parts.push(ago(nowSeconds - live.tipTime));}
      return { kind, title: $localize`:@@search.answer.block:Latest block`, value: n(live.tipHeight), detail: parts.join(' · '), route: ['/block', String(live.tipHeight)] };
    }
    case 'waiting': {
      if (live.waiting == null) {return null;}
      return { kind, title: $localize`:@@search.answer.waiting:Waiting to be mined`, value: $localize`:@@search.answer.waiting-count:${n(live.waiting)}:COUNT: transactions`, detail: live.fastestFee != null ? $localize`:@@search.answer.next-needs:Next block needs ${rate(live.fastestFee)}:RATE:` : '', route: ['/mempool-block', '0'] };
    }
    case 'halving': {
      if (live.tipHeight == null) {return null;}
      const next = (Math.floor(live.tipHeight / HALVING_INTERVAL) + 1) * HALVING_INTERVAL;
      const left = next - live.tipHeight;
      const days = Math.round((left * 10) / (60 * 24));
      return { kind, title: $localize`:@@search.answer.halving:Next halving`, value: $localize`:@@search.answer.at-block:Block ${n(next)}:HEIGHT:`, detail: $localize`:@@search.answer.halving-left:${n(left)}:BLOCKS: blocks to go, about ${n(days)}:DAYS: days`, route: ['/mining'] };
    }
    case 'difficulty': {
      if (live.difficultyChange == null) {return null;}
      const sign = live.difficultyChange > 0 ? '+' : '';
      return {
        kind, title: $localize`:@@search.answer.difficulty:Next difficulty change`,
        value: `${sign}${(Math.round(live.difficultyChange * 100) / 100).toFixed(2)}%`,
        detail: live.difficultyBlocksLeft != null ? $localize`:@@search.answer.in-blocks:In ${n(live.difficultyBlocksLeft)}:BLOCKS: blocks` : '',
        route: ['/mining'],
      };
    }
  }
}

function ago(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 60) {return justNow();}
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) {return agoText(minutes, 'min');}
  const hours = Math.round(minutes / 60);
  return agoText(hours, 'h');
}
