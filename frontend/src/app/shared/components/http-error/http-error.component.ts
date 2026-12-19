import { HttpErrorResponse } from '@angular/common/http';
import { Component, Input } from '@angular/core';

/**
 * True when the server says the thing asked for does not exist, rather than
 * that it failed. A 404, or a body that says "not found", reads as missing.
 * The backend answers an unknown transaction or block hash with a 500 and
 * "Failed to get ...", which cannot be told apart from an outage, so that case
 * is "maybe missing": the card says so and still offers Try again.
 */
export function errorKind(error: HttpErrorResponse | null | undefined): 'missing' | 'maybe-missing' | 'failed' {
  if (!error) {
    return 'failed';
  }
  const body = typeof error.error === 'string' ? error.error : (error.error?.error ?? error.error?.message ?? '');
  const text = String(body ?? '');
  if (error.status === 404 || /not found/i.test(text)) {
    return 'missing';
  }
  if (error.status >= 500 && /failed to get/i.test(text)) {
    return 'maybe-missing';
  }
  return 'failed';
}

@Component({
  selector: 'app-http-error',
  templateUrl: './http-error.component.html',
  styleUrls: ['./http-error.component.scss'],
  standalone: false,
})
export class HttpErrorComponent {
  @Input() error: HttpErrorResponse | null;
  /** Title shown instead of the projected one when the thing does not exist. */
  @Input() missingTitle: string | null = null;

  get kind(): 'missing' | 'maybe-missing' | 'failed' {
    return errorKind(this.error);
  }

  get showMissingTitle(): boolean {
    return !!this.missingTitle && this.kind !== 'failed';
  }

  retry(): void {
    window.location.reload();
  }
}
