import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnDestroy, OnInit, Optional } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription, filter as only, map, take } from 'rxjs';
import { StateService } from '@app/services/state.service';
import { WebsocketService } from '@app/services/websocket.service';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { CompactFiltersApiService, CompactFilterVerification } from './compact-filters.service';
import { LIGHT_STYLES, LightHeadComponent, filterNetwork } from './light-client-look';
import { cameWrong, readInParts } from './filter-parts';
import { scanFilterRange } from './local-filter-scan';

const STEP = 8, MOST = 32;

@Component({
  selector: 'app-light-client-verify',
  standalone: true,
  imports: [CommonModule, FormsModule, LightHeadComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-light-head heading="Can I trust these filters?" i18n-heading="@@mempool.light-trust.can-i-trust-these-filters"></app-light-head>
      <section class="panel">
        <h2 *ngIf="!error" [class.good]="localHeaders !== null">{{ localHeaders !== null ? fit(localHeaders) : verifying ? say.checking : say.letYourDeviceCheckThem }}</h2>
        <div class="chain" [class.busy]="verifying" aria-hidden="true"><i *ngFor="let link of links" [class.done]="link >= links.length - checked"></i></div>
        <p *ngIf="localHeaders === null && !error" i18n="@@mempool.light-trust.a-changed-filter-would-break-the-c">A changed filter would break the chain.</p>
        <p *ngIf="localHeaders !== null" role="status" i18n="@@mempool.light-trust.your-device-checked-our-filters-fo">Your device checked our filters for blocks {{ startHeight | number }} to {{ stopHeight | number }}.</p>
        <p *ngIf="error" class="wrong" role="alert">{{ error }}</p>
        <button type="button" class="btn btn-primary wide" (click)="verifyOwned()" [disabled]="verifying">{{ verifying ? say.checking : localHeaders !== null ? say.checkAgain : say.check }}</button>
        <details><summary i18n="@@mempool.light-trust.choose-blocks">Choose blocks</summary><div class="two">
          <div class="field"><label for="light-client-verify-start" i18n="@@mempool.light-trust.from">From</label><input type="number" inputmode="numeric" class="form-control" id="light-client-verify-start" [(ngModel)]="startHeight" (ngModelChange)="chose()"></div>
          <div class="field"><label for="light-client-verify-stop" i18n="@@mempool.light-trust.to">To</label><input type="number" inputmode="numeric" class="form-control" id="light-client-verify-stop" [(ngModel)]="stopHeight" (ngModelChange)="chose()"></div>
        </div></details>
      </section>
      <section *ngIf="canCompare" class="panel">
        <h2 *ngIf="!report" i18n="@@mempool.light-trust.do-other-servers-say-the-same">Do other servers say the same?</h2>
        <div *ngIf="report as r" role="status"><h2 [class.good]="agreed" [class.bad]="r.conflicts_found > 0">{{ agreed ? same(r.checked_providers.length) : r.conflicts_found > 0 ? say.serversGaveDifferentAnswers : say.notFinishedYet }}</h2></div>
        <button type="button" class="btn btn-outline-primary" (click)="runVerification()" [disabled]="verifying" i18n="@@mempool.light-trust.ask-them">Ask them</button>
      </section>
    </div>
  `,
  styles: [LIGHT_STYLES, `
    .wrong { font-size: 1.35rem; font-weight: 700; }
    .chain { display: grid; gap: 14px 12px; grid-template-columns: repeat(8, minmax(0, 34px)); justify-content: center; padding: 4px 0; width: 100%; }
    .chain i { aspect-ratio: 1; background: var(--u-surface-inset); border: 2px solid var(--u-border-strong); border-radius: 6px; position: relative; }
    .chain i:not(:nth-child(8n))::after { background: var(--u-border-strong); content: ''; height: 3px; left: calc(100% + 2px); position: absolute; top: calc(50% - 1.5px); width: 12px; }
    .chain .done { background: var(--u-state-proven); border-color: var(--u-state-proven); }
    .chain .done::after { background: var(--u-state-proven); }
    @media (prefers-reduced-motion: no-preference) { .busy i:not(.done) { animation: look 1.2s infinite; } .busy i:not(.done):nth-child(2n) { animation-delay: .3s; } }
    @keyframes look { 50% { border-color: var(--u-brand); } }
  `],
})
export class LightClientVerifyComponent implements OnInit, OnDestroy {
  fit(count: number): string { return $localize`:@@mempool.light-trust.fit:✓ All ${count}:n: fit together`; }
  same(count: number): string { return $localize`:@@mempool.light-trust.same:✓ All ${count}:n: servers say the same`; }
  /** Words the page switches between. */
  readonly say = {
    checking: $localize`:@@mempool.common.checking:Checking…`,
    letYourDeviceCheckThem: $localize`:@@mempool.light-trust.let-your-device-check-them:Let your device check them`,
    checkAgain: $localize`:@@mempool.ms-devices.check-again:Check again`,
    check: $localize`:@@mempool.common.check:Check`,
    serversGaveDifferentAnswers: $localize`:@@mempool.light-trust.servers-gave-different-answers:Servers gave different answers`,
    notFinishedYet: $localize`:@@mempool.light-trust.not-finished-yet:Not finished yet`,
  };
  network = 'main';
  startHeight: number | null = 0;
  stopHeight: number | null = STEP - 1;
  verifying = false;
  /** How many of our filters this device checked. */
  localHeaders: number | null = null;
  /** The same, while the check still runs. */
  checked = 0;
  report: CompactFilterVerification | null = null;
  error: string | null = null;
  /** Only once somebody watches other servers for us. */
  canCompare = false;
  private request?: Subscription;
  private tip?: Subscription;
  private servers?: Subscription;

  constructor(private cfApi: CompactFiltersApiService, private cdr: ChangeDetectorRef, @Optional() private state?: StateService, @Optional() private ws?: WebsocketService) {}

  ngOnInit(): void {
    this.network = filterNetwork(this.state?.network);
    this.ws?.want(['blocks']);
    this.tip = this.state?.chainTip$.pipe(only((height) => height > STEP), take(1)).subscribe((height) => { this.stopHeight = height - 1; this.startHeight = height - STEP; this.cdr.markForCheck(); });
    this.servers = this.cfApi.getOverview$().subscribe({ next: (seen) => { this.canCompare = seen?.healthy_providers > 0; this.cdr.markForCheck(); }, error: () => {} });
  }
  ngOnDestroy(): void { this.tip?.unsubscribe(); this.servers?.unsubscribe(); this.edited(); }

  get links(): number[] {
    const count = this.stopHeight - this.startHeight + 1;
    return Array.from({ length: Number.isSafeInteger(count) && count > 0 && count <= MOST ? count : STEP }, (_, i) => i);
  }
  /** Agreement counts only when the run finished, asked somebody and found no conflict. */
  get agreed(): boolean { return this.report?.status === 'completed' && this.report.all_agree === true && this.report.conflicts_found === 0 && this.report.checked_providers?.length > 0; }

  chose(): void { this.tip?.unsubscribe(); this.edited(); }
  edited(): void { this.request?.unsubscribe(); this.verifying = false; this.report = null; this.localHeaders = null; this.checked = 0; this.error = null; }

  verifyOwned(): void {
    this.edited();
    const start = this.startHeight, stop = this.stopHeight;
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(stop) || start < 0 || stop < start || stop - start >= MOST) { this.error = $localize`:@@mempool.light-trust.choose:Choose 1 to ${MOST}:n: blocks in a row.`; return; }
    this.tip?.unsubscribe();
    this.verifying = true;
    const wrong = $localize`:@@mempool.light-trust.these-filters-do-not-fit-together-do:These filters do not fit together. Do not trust them.`;
    this.request = readInParts((from, to) => this.cfApi.getRanges$(from, to, this.network), start, stop).pipe(
      map((part) => scanFilterRange(part.ranges, new Uint8Array(), part.start, part.end, this.network).total_scanned),
    ).subscribe({
      next: (count) => { this.checked += count; this.cdr.markForCheck(); },
      error: (err) => {
        const stage = err?.error?.stage;
        this.failed(cameWrong(err) ? wrong : stage === 'invalid-filter-height' ? $localize`:@@mempool.light-trust.one-of-these-blocks-does-not-exist-y:One of these blocks does not exist yet.` : stage === 'invalid-filter-checkpoint' ? $localize`:@@mempool.light-trust.we-only-have-filters-for-bitcoin-its:We only have filters for Bitcoin itself so far.` : $localize`:@@mempool.common.off:Not available right now.`);
      },
      complete: () => { this.localHeaders = this.checked; this.verifying = false; this.cdr.markForCheck(); },
    });
  }
  private failed(why: string): void { this.error = why; this.checked = 0; this.verifying = false; this.cdr.markForCheck(); }

  runVerification(): void {
    this.edited();
    this.verifying = true;
    this.request = this.cfApi.executeVerification$({ start_height: this.startHeight, end_height: this.stopHeight, providers: [] }).subscribe({
      next: (res) => { this.report = res; this.verifying = false; this.cdr.markForCheck(); },
      error: (err) => { this.verifying = false; this.error = loadFailureMessage(classifyLoadFailure(err)); this.cdr.markForCheck(); },
    });
  }
}
