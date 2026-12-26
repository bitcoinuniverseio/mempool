import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { GlobalNetworkApiService, GlobalNetworkSelfCheckResult } from './global-network.service';
import { StateService } from '@app/services/state.service';
import { defer, finalize, Subject, Subscription, takeUntil, timeout } from 'rxjs';
import { GLOBAL_STYLES, GlobalHeadComponent, ReachPictureComponent, splitAddress, usualPort } from './global-look';

@Component({
  selector: 'app-global-network-self-check',
  standalone: true,
  imports: [CommonModule, FormsModule, GlobalHeadComponent, ReachPictureComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-global-head heading="Can others reach my node?" i18n-heading="@@mempool.nodes.reach"></app-global-head>
      <section class="panel">
        <app-reach-picture [open]="result ? result.reachable : null"></app-reach-picture>
        <div class="answer" aria-live="polite">
          <ng-container *ngIf="result as r">
            <h2 [class.good]="r.reachable" [class.bad]="!r.reachable">{{ resultLabel }}</h2>
            <p *ngIf="r.reachable" i18n="@@mempool.nodes.answers-at">Something answers at {{ r.endpoint_address }} in {{ r.latency_ms | number:'1.0-0' }} ms. We did not check that it is Bitcoin.</p>
            <ol *ngIf="!r.reachable"><li i18n="@@mempool.nodes.q1">Is your node running?</li><li i18n="@@mempool.nodes.q2">Does your router send port {{ r.port }} to it?</li><li i18n="@@mempool.nodes.q3">Is this your internet address, not your home one?</li></ol>
          </ng-container>
        </div>
        <p *ngIf="errorMessage" role="alert"><b>{{ errorMessage }}</b></p>
        <form (ngSubmit)="runSelfCheck()" #checkForm="ngForm">
          <div class="wide"><label for="endpointInput" i18n="@@mempool.nodes.ip">Internet address</label><input id="endpointInput" type="text" class="form-control" placeholder="203.0.113.10" autocomplete="off" autocapitalize="off" spellcheck="false" [(ngModel)]="endpointAddress" (ngModelChange)="clearResult()" name="endpointAddress" required [disabled]="probing"></div>
          <div><label for="portInput" i18n="@@mempool.nodes.port">Port</label><input id="portInput" type="number" inputmode="numeric" class="form-control" [(ngModel)]="port" (ngModelChange)="clearResult()" name="port" min="1" max="65535" required [disabled]="probing"></div>
          <button type="submit" class="btn btn-primary" [disabled]="probing || checkForm.invalid">{{ probing ? words.busy : result || errorMessage ? words.again : words.check }}</button>
        </form>
        <details *ngIf="result as r"><summary i18n="@@mempool.common.details">Details</summary><dl class="more"><dt i18n="@@mempool.nodes.address">Address</dt><dd>{{ r.resolved_address }}:{{ r.port }}</dd><dt i18n="@@mempool.nodes.from">Checked from</dt><dd>{{ r.probed_from_region }}</dd><dt i18n="@@mempool.nodes.checked-at">Checked at</dt><dd>{{ r.probed_at | date:'medium' }}</dd><dt i18n="@@mempool.nodes.encryption">Encryption</dt><dd i18n="@@mempool.nodes.unchecked">Not checked</dd></dl></details>
      </section>
    </div>
  `,
  styles: [GLOBAL_STYLES, `
    form { display: grid; gap: 12px; grid-template-columns: minmax(0, 1fr) 7rem; text-align: left; width: 100%; }
    label { font-weight: 600; margin: 0 0 6px; }
    input { min-height: 52px; }
    form .btn { grid-column: 1 / -1; }
    form > div { align-content: end; display: grid; }
    .answer { display: grid; gap: 12px; }
    .answer:empty { display: none; }
    .answer p { overflow-wrap: anywhere; }
    @media (max-width: 479px) { .wide { grid-column: 1 / -1; } }
    ol { display: grid; gap: 8px; margin: 0; padding-left: 24px; text-align: left; }
  `],
})
export class GlobalNetworkSelfCheckComponent implements OnInit, OnDestroy {
  /** Words the template chooses between. */
  readonly words = {
    busy: $localize`:@@mempool.real.busy:Checking…`,
    again: $localize`:@@mempool.reached.again:Check again`,
    check: $localize`:@@mempool.common.check:Check`,
  };
  private readonly cancelled$ = new Subject<void>();
  private readonly subscriptions = new Subscription();
  private destroyed = false;
  private revision = 0;
  private network: string;
  endpointAddress = '';
  port = 8333;
  probing = false;
  errorMessage: string | null = null;
  result: GlobalNetworkSelfCheckResult | null = null;

  constructor(
    private api: GlobalNetworkApiService,
    private cd: ChangeDetectorRef,
    private state: StateService
  ) { this.network = state.network; this.port = usualPort(state.network); }

  get resultLabel(): string { return this.result?.reachable ? $localize`:@@mempool.nodes.yes-reach:Yes, others can reach it` : $localize`:@@mempool.nodes.no-reach:No, we could not reach it`; }

  ngOnInit(): void {
    this.subscriptions.add(this.state.networkChanged$.subscribe(network => {
      if (network !== this.network) { this.clearResult(); }
      if (this.port === usualPort(this.network)) { this.port = usualPort(network); }
      this.network = network;
    }));
  }

  clearResult(): void {
    this.revision++; this.cancelled$.next(); this.probing = false;
    this.result = null; this.errorMessage = null; this.cd.markForCheck();
  }

  ngOnDestroy(): void {
    this.destroyed = true; this.clearResult(); this.subscriptions.unsubscribe(); this.cancelled$.complete();
  }

  private validReceipt(res: GlobalNetworkSelfCheckResult, endpoint: string, port: number): boolean {
    const text = (value: unknown, limit: number): boolean => typeof value === 'string' && value.length > 0 && value.length <= limit;
    return !!res && text(res.check_id, 128) && res.endpoint_address === endpoint && res.port === port &&
      text(res.resolved_address, 128) && text(res.probed_from_region, 128) && typeof res.reachable === 'boolean' &&
      res.bip324_handshake === null && !res.user_agent && res.services == null &&
      text(res.probed_at, 64) && Number.isFinite(Date.parse(res.probed_at)) &&
      (res.reachable ? Number.isFinite(res.latency_ms) && res.latency_ms >= 0 && res.error === null :
        res.latency_ms === null && text(res.error, 1024));
  }

  runSelfCheck(): void {
    if (this.destroyed || this.probing) { return; }
    const { host: endpoint, port } = splitAddress(this.endpointAddress, this.port);
    if (!endpoint || endpoint.length > 255 || !Number.isInteger(port) || port < 1 || port > 65535) {
      this.errorMessage = $localize`:@@mempool.nodes.enter:Enter an address and a port from 1 to 65535.`; return;
    }
    this.endpointAddress = endpoint; this.port = port;
    const revision = this.revision;
    this.probing = true;
    this.errorMessage = null;
    this.result = null;

    defer(() => this.api.performSelfCheck$(endpoint, port)).pipe(timeout(15000), takeUntil(this.cancelled$),
      finalize(() => { if (revision === this.revision) { this.probing = false; this.cd.markForCheck(); } })).subscribe({
      next: res => {
        if (this.destroyed || revision !== this.revision) { return; }
        if (!this.validReceipt(res, endpoint, port)) {
          this.errorMessage = $localize`:@@mempool.nodes.unreadable:The check returned an answer we could not read.`;
          this.result = null;
        } else { this.result = res; }
        this.probing = false;
        this.cd.markForCheck();
      },
      error: err => {
        if (this.destroyed || revision !== this.revision) { return; }
        this.errorMessage = err?.status === 400 ? $localize`:@@mempool.nodes.home:Use your internet address. Home addresses like 192.168.1.5 do not work here.` : $localize`:@@mempool.nodes.not-now:Could not check this node right now.`;
        this.probing = false;
        this.cd.markForCheck();
      },
    });
  }
}
