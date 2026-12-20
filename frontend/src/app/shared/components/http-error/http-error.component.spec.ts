import { HttpErrorResponse } from '@angular/common/http';
import { describe, expect, it } from 'vitest';
import { errorKind } from './http-error.component';

const err = (status: number, error: unknown) => new HttpErrorResponse({ status, error });

describe('errorKind', () => {
  it('reads a 404 as missing', () => {
    expect(errorKind(err(404, { error: 'Block not found at requested height' }))).toBe('missing');
  });

  it('reads a "not found" body as missing whatever the status', () => {
    expect(errorKind(err(400, 'Transaction not found'))).toBe('missing');
  });

  it('reads the backend "Failed to get" 500 as maybe missing', () => {
    expect(errorKind(err(500, { error: 'Failed to get transaction' }))).toBe('maybe-missing');
  });

  it('reads any other failure as failed', () => {
    expect(errorKind(err(502, 'Bad Gateway'))).toBe('failed');
    expect(errorKind(err(0, null))).toBe('failed');
    expect(errorKind(null)).toBe('failed');
  });
});
