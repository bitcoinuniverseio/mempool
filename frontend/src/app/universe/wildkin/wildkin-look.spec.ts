import { expect, it } from 'vitest';
import { creatureSays, generationSays } from './wildkin-look';

it('says what a creature does in plain words and Not known for the rest', () => {
  expect([creatureSays('active'), creatureSays('braided'), creatureSays('odd'), creatureSays(undefined)]).toEqual(['At home', 'Has a child', 'Not known', 'Not known']);
  expect([generationSays(0), generationSays(2)]).toEqual(['First family', 'Generation 2']);
});
