import { ChangeDetectionStrategy, Component, ElementRef, HostBinding, Input, NgZone, OnDestroy, ViewChild, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';

/** One stop on a trail: a block, a transaction or the asset it carries. */
export interface TrailStep {
  readonly kind: 'block' | 'tx' | 'inscription' | 'rune' | 'address' | 'collection';
  /** The big line: a height, a short id, a name. */
  readonly label: string;
  /** The small line above it; defaults to the kind's own name. */
  readonly caption?: string;
  /** Router link; a step without one is where the reader is now. */
  readonly link?: readonly (string | number)[] | null;
  /** Artwork shown in place of the kind's icon. */
  readonly image?: string | null;
}

const CAPTIONS: Readonly<Record<TrailStep['kind'], string>> = {
  block: 'Block', tx: 'Transaction', inscription: 'Inscription', rune: 'Rune', address: 'Address', collection: 'Collection',
};

/** Shortens a long id to its first and last characters. */
export function trailShort(id: string | null | undefined, keep = 6): string {
  if (!id) { return ''; }
  return id.length > keep * 2 + 1 ? `${id.slice(0, keep)}…${id.slice(-keep)}` : id;
}

/**
 * The visual trail that ties a block, the transaction inside it and the asset
 * that transaction carries together, so a reader can walk back along the chain
 * with one tap on each stop.
 */
@Component({
  selector: 'app-universe-trail',
  standalone: true,
  imports: [CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['./trail.component.scss'],
  template: `
    <nav #strip class="trail" data-scroll-region aria-label="Where this sits on chain" *ngIf="steps?.length" (scroll)="edges()">
      <ol>
        <li *ngFor="let step of steps; let last = last; trackBy: trackStep" [class.here]="!step.link">
          <a *ngIf="step.link; else here" class="stop" [routerLink]="step.link" [attr.data-kind]="step.kind">
            <ng-container *ngTemplateOutlet="body; context: { $implicit: step }"></ng-container>
          </a>
          <ng-template #here>
            <span class="stop" aria-current="page" [attr.data-kind]="step.kind">
              <ng-container *ngTemplateOutlet="body; context: { $implicit: step }"></ng-container>
            </span>
          </ng-template>
          <span class="link" *ngIf="!last" aria-hidden="true"><i></i></span>
        </li>
      </ol>
    </nav>

    <ng-template #body let-step>
      <span class="ico" [class.art]="!!step.image">
        <img *ngIf="step.image; else glyph" [src]="step.image" alt="" decoding="async">
        <ng-template #glyph>
          <ng-container [ngSwitch]="step.kind">
            <svg *ngSwitchCase="'block'" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M12 2 3 7v10l9 5 9-5V7z"/><path d="m3 7 9 5 9-5M12 12v10"/></svg>
            <svg *ngSwitchCase="'tx'" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h13l-3-3M20 16H7l3 3"/></svg>
            <svg *ngSwitchCase="'address'" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="6" width="18" height="13" rx="3"/><path d="M16 12h2M3 10h18"/></svg>
            <svg *ngSwitchDefault viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/></svg>
          </ng-container>
        </ng-template>
      </span>
      <span class="txt">
        <small>{{ step.caption || captions[step.kind] }}</small>
        <b>{{ step.label }}</b>
      </span>
    </ng-template>
  `,
})
export class TrailComponent implements OnDestroy {
  @Input() steps: readonly TrailStep[] | null = null;
  /** Glass look for use on a dark, art-filled banner. */
  @HostBinding('class.glass') @Input() glass = false;
  readonly captions = CAPTIONS;

  private readonly zone = inject(NgZone);
  private strip: HTMLElement | null = null;
  private resize: ResizeObserver | null = null;

  /** Fades the edge that hides more stops, so a cut stop reads as "swipe for more". */
  @ViewChild('strip') set stripRef(ref: ElementRef<HTMLElement> | undefined) {
    this.resize?.disconnect();
    this.strip = ref?.nativeElement ?? null;
    if (!this.strip) { return; }
    if (typeof ResizeObserver !== 'undefined') {
      this.zone.runOutsideAngular(() => {
        this.resize = new ResizeObserver(() => this.edges());
        this.resize.observe(this.strip as HTMLElement);
        const list = this.strip?.firstElementChild;
        if (list) { this.resize.observe(list); }
      });
    }
    this.edges();
  }

  edges(): void {
    const el = this.strip;
    if (!el) { return; }
    const more = el.scrollWidth - el.clientWidth;
    el.classList.toggle('more-end', more > 2 && el.scrollLeft < more - 2);
    el.classList.toggle('more-start', more > 2 && el.scrollLeft > 2);
  }

  ngOnDestroy(): void {
    this.resize?.disconnect();
  }

  trackStep(_: number, step: TrailStep): string {
    return `${step.kind}:${step.label}`;
  }
}
