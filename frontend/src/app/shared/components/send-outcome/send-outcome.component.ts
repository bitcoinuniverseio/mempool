import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { SendOutcome } from './send-outcome';

@Component({
  selector: 'app-send-outcome',
  standalone: true,
  imports: [CommonModule, RouterModule, RelativeUrlPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section *ngIf="outcome as say" role="alert" [class]="say.kind">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path [attr.d]="icon" /></svg>
      <div><strong>{{ say.title }}</strong><p>{{ say.text }}</p></div>
      <a *ngFor="let id of say.txids; let i = index" class="btn btn-primary" [routerLink]="['/tx/' | relativeUrl, id]">{{ see(say.txids.length, i) }}</a>
    </section>
  `,
  styles: [`
    :host { display: block; }
    section { align-items: center; background: var(--u-surface-raised); border: 2px solid var(--u-border-strong); border-radius: var(--u-radius-md); color: var(--u-text-primary); display: flex; flex-wrap: wrap; gap: 0.75rem 1rem; margin: 1rem 0; padding: 1rem 1.25rem; text-align: left; }
    section.unknown { border-color: var(--u-state-pending); }
    svg { fill: none; flex: none; height: 48px; stroke: var(--u-state-unavailable); stroke-linecap: round; stroke-linejoin: round; stroke-width: 1.7; width: 48px; }
    .unknown svg, .not-sent svg { stroke: var(--u-state-pending); }
    .confirmed svg, .waiting svg { stroke: var(--u-state-proven); }
    div { flex: 1 1 12rem; min-width: 0; }
    strong { font-size: 1.25rem; }
    p { margin: 0; overflow-wrap: anywhere; }
    .btn { align-items: center; display: inline-flex; flex: 1 1 100%; justify-content: center; min-height: 48px; }
    .btn:focus-visible { outline: 2px solid var(--u-focus-ring); outline-offset: 2px; }
    @media (min-width: 768px) { .btn { flex: 0 0 auto; } }
  `],
})
export class SendOutcomeComponent {
  see(count: number, index: number): string { return count > 1 ? $localize`:@@mempool.outcome.see-n:Check payment ${index + 1}:n:` : $localize`:@@mempool.outcome.see:Check this payment`; }
  @Input() outcome: SendOutcome | null = null;
  get icon(): string {
    switch (this.outcome?.kind) {
      case 'refused': return 'm8.500 8.500 7 7M15.500 8.500l-7 7';
      case 'confirmed': return 'm7.500 12.500 3 3 6-7';
      case 'waiting': return 'M12 6.500V12l3.500 2';
      default: return 'M12 7v6M12 16.500v.500';
    }
  }
}
