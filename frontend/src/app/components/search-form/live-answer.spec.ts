import { describe, expect, it } from 'vitest';
import { liveAnswerFor, liveAnswerKind, LiveSnapshot } from './live-answer';

const live: LiveSnapshot = {
  fastestFee: 2.6,
  hourFee: 1,
  economyFee: 0.2,
  tipHeight: 980_727,
  tipPool: 'Foundry USA',
  tipTime: 1_000_000,
  waiting: 120_325,
  difficultyChange: 1.8512,
  difficultyBlocksLeft: 1_045,
};

describe('liveAnswer', () => {
  it('recognises plain questions', () => {
    expect(liveAnswerKind('fees')).toBe('fee');
    expect(liveAnswerKind('How much to send?')).toBe('fee');
    expect(liveAnswerKind('latest block')).toBe('block');
    expect(liveAnswerKind('is the mempool busy')).toBe('waiting');
    expect(liveAnswerKind('next halving')).toBe('halving');
    expect(liveAnswerKind('difficulty')).toBe('difficulty');
    expect(liveAnswerKind('foundry')).toBeNull();
    expect(liveAnswerKind('bc1qxyz')).toBeNull();
  });

  it('answers with live numbers', () => {
    expect(liveAnswerFor('fees', live)).toMatchObject({ value: '2.6 sat/vB', detail: 'About 1 hour: 1 sat/vB · Cheapest: 0.2 sat/vB' });
    expect(liveAnswerFor('latest block', live, 1_000_000 + 12 * 60)).toMatchObject({ value: '980,727', detail: 'Foundry USA · 12 min ago', route: ['/block', '980727'] });
    expect(liveAnswerFor('waiting', live)?.value).toBe('120,325 transactions');
    expect(liveAnswerFor('halving', live)).toMatchObject({ value: 'Block 1,050,000', detail: '69,273 blocks to go, about 481 days' });
    expect(liveAnswerFor('difficulty', live)).toMatchObject({ value: '+1.85%', detail: 'In 1,045 blocks' });
  });

  it('stays quiet until the numbers arrive', () => {
    const empty: LiveSnapshot = { fastestFee: null, hourFee: null, economyFee: null, tipHeight: null, tipPool: null, tipTime: null, waiting: null, difficultyChange: null, difficultyBlocksLeft: null };
    expect(liveAnswerFor('fees', empty)).toBeNull();
    expect(liveAnswerFor('halving', empty)).toBeNull();
  });
});
