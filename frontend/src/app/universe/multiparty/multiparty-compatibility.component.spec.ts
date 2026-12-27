import { describe, expect, it } from 'vitest';
import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { MultipartyCompatibilityComponent } from './multiparty-compatibility.component';

describe('hardware compatibility source absence', () => {
  it('surfaces the real 503 contract without vendor claims', () => {
    const page = new MultipartyCompatibilityComponent({ getCompatibility$: () => throwError(() => new HttpErrorResponse({ status: 503 })) } as never, { markForCheck() {} } as never);
    page.ngOnInit(); expect(page.loading).toBe(false);
    expect(page.error).toBe('Not available right now.'); page.ngOnDestroy();
  });
  it('says nothing is tested only when the server says so', () => {
    const page = (error: unknown) => { const p = new MultipartyCompatibilityComponent({ getCompatibility$: () => throwError(() => new HttpErrorResponse({ status: 503, error })) } as never, { markForCheck() {} } as never); p.ngOnInit(); return p.untested; };
    expect(page({ stage: 'unavailable-signing-source' })).toBe(true);
    expect(page(null)).toBe(false);
  });
  it('does not treat an arbitrary response as verified compatibility', () => {
    const page = new MultipartyCompatibilityComponent({ getCompatibility$: () => of({ supported: true }) } as never, { markForCheck() {} } as never);
    page.ngOnInit(); expect(page.error).toContain('Not available');
  });
});
