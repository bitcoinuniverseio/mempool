import { ChangeDetectionStrategy, Component, Input } from '@angular/core';

@Component({
  selector: 'app-swap-mark', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<svg viewBox="0 0 24 24" aria-hidden="true" [attr.class]="mark"><circle cx="12" cy="12" r="10" /><path [attr.d]="icon" /></svg>',
  styles: [`
    :host { display: block; flex: none; }
    svg { display: block; fill: none; height: 48px; stroke: var(--u-text-muted); stroke-linecap: round; stroke-linejoin: round; stroke-width: 1.7; width: 48px; }
    .good { stroke: var(--u-state-proven); }
    .wait { stroke: var(--u-state-pending); }
    .bad { stroke: var(--u-state-unavailable); }
  `],
})
export class SwapMarkComponent {
  @Input() mark: 'good' | 'wait' | 'bad' | 'unsure' = 'unsure';
  get icon(): string {
    return { good: 'm7.500 12.500 3 3 6-7', wait: 'M12 6.500V12l3.500 2', bad: 'm8.500 8.500 7 7M15.500 8.500l-7 7', unsure: 'M7.500 12h9' }[this.mark];
  }
}
