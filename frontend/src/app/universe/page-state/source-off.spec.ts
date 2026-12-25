import { expect, it } from 'vitest';
import { HttpErrorResponse } from '@angular/common/http';
import { sourceOff } from './source-off';

it('calls a source absent only when the server says so', () => {
  expect(sourceOff(new HttpErrorResponse({ status: 503, error: { stage: 'unavailable-probe-fleet' } }))).toBe(true);
  expect(sourceOff(new HttpErrorResponse({ status: 503, error: '<html>' }))).toBe(false);
  expect(sourceOff(new HttpErrorResponse({ status: 502, error: { stage: 'unavailable-probe-fleet' } }))).toBe(false);
  expect(sourceOff(new HttpErrorResponse({ status: 0 }))).toBe(false);
  expect(sourceOff(new Error('shape'))).toBe(false);
  expect(sourceOff(null)).toBe(false);
});
