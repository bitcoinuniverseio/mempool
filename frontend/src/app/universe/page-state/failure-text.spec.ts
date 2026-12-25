import { describe, expect, it } from 'vitest';
import { failureText } from './failure-text';

describe('failureText', () => {
  it.each([400, 422])('blames the input on %i', status => { expect(failureText({ status }, 'Wrong file.')).toBe('Wrong file.'); });
  it.each([{ status: 0 }, { status: 404 }, { status: 429 }, { status: 503 }, new Error('x'), null, undefined])('never blames the input for %j', error => {
    expect(failureText(error, 'Wrong file.')).toBe('Not available right now.');
  });
});
