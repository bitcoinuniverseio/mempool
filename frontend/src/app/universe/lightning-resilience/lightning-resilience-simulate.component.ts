import { Component, Inject, OnDestroy, OnInit, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { LightningResilienceApiService } from './lightning-resilience.service';
import { LightningHeadComponent, SlotGridComponent } from './lightning-health';

interface Field { key: string; label: string; max: number; }

@Component({
  selector: 'app-lightning-resilience-simulate',
  standalone: true,
  imports: [CommonModule, FormsModule, LightningHeadComponent, SlotGridComponent],
  template: `
    <div class="container-xl py-4">
      <app-lightning-head title="Can you block a channel?" i18n-title="@@mempool.jam.can-you-block-a-channel"></app-lightning-head>
      <div class="play">
        <section class="picture" aria-live="polite" [class.busy]="!simulationResult">
          <ng-container *ngIf="view as r">
            <h2 [class]="verdict.kind"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path [attr.d]="verdict.kind === 'open' ? 'm7.500 12.500 3 3 6-7' : 'm8.500 8.500 7 7M15.500 8.500l-7 7'" /></svg>{{ verdict.title }}</h2>
            <app-slot-grid [used]="r.accepted_htlc_count ?? 0" [total]="slots"></app-slot-grid>
            <p><b>{{ r.accepted_htlc_count | number }}</b>&ngsp;<ng-container i18n="@@mempool.jam.of-n-slots-taken">of {{ slots | number }} slots taken</ng-container></p>
            <p *ngIf="r.locked_liquidity_sats !== null"><b>{{ r.locked_liquidity_sats | number }} sats</b>&ngsp;<ng-container i18n="@@mempool.jam.stuck">stuck</ng-container></p>
            <p *ngIf="r.hypothetical_unconditional_fee_sats"><ng-container i18n="@@mempool.jam.it-would-cost">It would cost</ng-container>&ngsp;<b>{{ r.hypothetical_unconditional_fee_sats | number:'1.0-0' }} sats</b>&ngsp;<ng-container i18n="@@mempool.jam.in-fees">in fees.</ng-container></p>
          </ng-container>
          <div *ngIf="error" class="problem" role="alert"><p>{{ error }}</p><button type="button" class="btn btn-primary" (click)="runSimulation()" i18n="@@mempool.common.retry">Retry</button></div>
          <p *ngIf="!view && !error" role="status" i18n="@@mempool.common.loading">Loading…</p>
        </section>
        <form (ngSubmit)="runSimulation()">
          <label for="attacker_htlc_count"><ng-container i18n="@@mempool.jam.payments-that-never-finish">Payments that never finish</ng-container>&ngsp;<output for="attacker_htlc_count">{{ params.attacker_htlc_count | number }}</output></label>
          <input type="range" id="attacker_htlc_count" name="attacker_htlc_count" min="0" max="600" step="1" [ngModel]="params.attacker_htlc_count" (ngModelChange)="edit('attacker_htlc_count', $event)">
          <label for="attacker_htlc_value_sats"><ng-container i18n="@@mempool.jam.size-of-each">Size of each</ng-container>&ngsp;<output for="attacker_htlc_value_sats">{{ params.attacker_htlc_value_sats | number }} sats</output></label>
          <input type="range" id="attacker_htlc_value_sats" name="attacker_htlc_value_sats" min="1000" max="50000" step="1000" [ngModel]="params.attacker_htlc_value_sats" (ngModelChange)="edit('attacker_htlc_value_sats', $event)">
          <label class="switch" for="quota-enabled"><input id="quota-enabled" name="quota-enabled" type="checkbox" role="switch" [ngModel]="params.circuit_breaker_enabled" (ngModelChange)="edit('circuit_breaker_enabled', $event)"><i aria-hidden="true"></i><ng-container i18n="@@mempool.jam.protect-the-channel">Protect the channel</ng-container></label>
          <ng-container *ngIf="params.circuit_breaker_enabled">
            <label for="slot-quota"><ng-container i18n="@@mempool.jam.slots-one-sender-may-take">Slots one sender may take</ng-container>&ngsp;<output for="slot-quota">{{ quota | number }}</output></label>
            <input type="range" id="slot-quota" name="slot-quota" min="0" [max]="slots" step="1" [ngModel]="quota" (ngModelChange)="editQuota($event)">
          </ng-container>
          <details>
            <summary i18n="@@mempool.jam.more-settings">More settings</summary>
            <ng-container *ngFor="let field of fields"><label [for]="field.key">{{ field.label }}</label><input class="form-control" type="number" [id]="field.key" [name]="field.key" [ngModel]="params[field.key]" (ngModelChange)="edit(field.key, $event)" min="0" [max]="field.max" step="1" required></ng-container>
          </details>
          <small i18n="@@mempool.jam.this-is-a-calculation-nothing-is-s">This is a calculation. Nothing is sent.</small>
        </form>
      </div>
    </div>
  `,
  styles: [`
    .play { display: grid; gap: 16px; }
    .picture, form { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); padding: 20px; }
    .picture { text-align: center; transition: opacity 150ms ease; }
    .picture p { font-size: 1.1rem; margin: 4px 0 0; text-wrap: balance; }
    app-slot-grid { margin-bottom: 12px; }
    b { white-space: nowrap; }
    h2 { align-items: center; display: flex; font-size: 1.4rem; font-weight: 700; gap: 10px; justify-content: center; }
    h2 svg { fill: none; flex: none; height: 40px; stroke: var(--u-state-unavailable); stroke-linecap: round; stroke-linejoin: round; stroke-width: 2; width: 40px; }
    h2.open svg { stroke: var(--u-state-proven); }
    .problem { align-items: center; display: flex; flex-direction: column; gap: 12px; }
    .btn { min-height: 44px; min-width: 120px; }
    form { display: flex; flex-direction: column; gap: 4px; }
    label { align-items: baseline; display: flex; font-weight: 600; gap: 12px; justify-content: space-between; margin: 8px 0 0; }
    output { color: var(--u-brand); font-size: 1.2rem; font-variant-numeric: tabular-nums; white-space: nowrap; }
    input[type=range] { accent-color: var(--u-brand); cursor: pointer; height: 44px; width: 100%; }
    .switch { align-items: center; cursor: pointer; justify-content: flex-start; min-height: 48px; position: relative; }
    .switch input { height: 100%; inset: 0; margin: 0; opacity: 0; position: absolute; width: 100%; }
    .switch i { background: var(--u-text-muted); border-radius: 999px; flex: none; height: 30px; position: relative; transition: background 150ms ease; width: 52px; }
    .switch i::after { background: var(--u-surface-raised); border-radius: 50%; content: ''; height: 24px; left: 3px; position: absolute; top: 3px; transition: transform 150ms ease; width: 24px; }
    .switch input:checked + i { background: var(--u-brand); }
    .switch input:checked + i::after { transform: translateX(22px); }
    .switch input:focus-visible + i { outline: 3px solid var(--u-focus-ring); outline-offset: 2px; }
    summary { align-items: center; cursor: pointer; display: flex; font-weight: 600; gap: 8px; list-style: none; min-height: 48px; }
    summary::-webkit-details-marker { display: none; }
    summary::after { border: solid var(--u-brand); border-width: 0 2.5px 2.5px 0; content: ''; height: 10px; transform: translateY(-3px) rotate(45deg); transition: transform 150ms ease; width: 10px; }
    details[open] summary::after { transform: translateY(2px) rotate(-135deg); }
    .form-control { min-height: 44px; }
    small { color: var(--u-text-secondary); font-size: 1rem; }
    @media (min-width: 992px) { .play { align-items: start; grid-template-columns: 1.3fr 1fr; } }
    @media (prefers-reduced-motion: reduce) { .picture, .switch i, .switch i::after { transition: none; } }
  `],
})
export class LightningResilienceSimulateComponent implements OnInit, OnDestroy {
  /** An ordinary channel, and one sender who fills it for an hour. */
  params: any = { channel_capacity_sats: 5000000, htlc_slot_count: 483, pending_value_limit_sats: 5000000, attacker_htlc_count: 500, attacker_hold_seconds: 3600, attacker_htlc_value_sats: 1000, honest_traffic_rate_per_min: 0, routing_base_fee_msat: 0, routing_fee_proportional_millionths: 0, upfront_fee_msat: 0, hold_time_fee_per_second_msat: 0, circuit_breaker_enabled: false };
  readonly fields: Field[] = [
    { key: 'channel_capacity_sats', label: $localize`:@@mempool.jam.channel-size-sats:Channel size (sats)`, max: 2100000000000000 }, { key: 'htlc_slot_count', label: $localize`:@@mempool.jam.slots:Slots`, max: 483 },
    { key: 'pending_value_limit_sats', label: $localize`:@@mempool.jam.most-that-may-wait-sats:Most that may wait (sats)`, max: 2100000000000000 }, { key: 'attacker_hold_seconds', label: $localize`:@@mempool.jam.stuck-for-seconds:Stuck for (seconds)`, max: 31536000 },
    { key: 'upfront_fee_msat', label: $localize`:@@mempool.jam.fee-to-enter-1-1000-sat:Fee to enter (1/1000 sat)`, max: 1000000000 }, { key: 'hold_time_fee_per_second_msat', label: $localize`:@@mempool.jam.fee-per-second-1-1000-sat:Fee per second (1/1000 sat)`, max: 1000000000 },
  ];
  quota = 100;
  simulating = false;
  simulationResult: any = null;
  error: string | null = null;
  /** The last picture stays, dimmed, until the next one is there. */
  private last: any = null;
  private request?: Subscription;
  private network?: Subscription;
  private timer?: ReturnType<typeof setTimeout>;
  private revision = 0;

  constructor(@Inject(LightningResilienceApiService) private api: LightningResilienceApiService, @Inject(ChangeDetectorRef) private cdr: ChangeDetectorRef) {}

  ngOnInit(): void {
    this.network = this.api.networkChanged$.subscribe(() => { this.last = null; this.invalidate(); this.soon(); });
    this.soon(0);
  }
  get view(): any { return this.simulationResult ?? this.last; }
  get slots(): number { return this.params.htlc_slot_count; }
  get verdict(): { kind: 'open' | 'blocked'; title: string } {
    const r = this.view, taken = r?.accepted_htlc_count ?? 0;
    if (r?.remaining_slots === 0) { return { kind: 'blocked', title: $localize`:@@mempool.jam.blocked-no-free-slot:Blocked. No free slot.` }; }
    if (this.params.circuit_breaker_enabled && taken >= this.quota) { return { kind: 'open', title: $localize`:@@mempool.jam.protected-still-open:Protected. Still open.` }; }
    if (taken < this.params.attacker_htlc_count) { return { kind: 'blocked', title: $localize`:@@mempool.jam.blocked-too-much-is-waiting:Blocked. Too much is waiting.` }; }
    return { kind: 'open', title: $localize`:@@mempool.jam.still-open:Still open` };
  }
  invalidate(): void {
    this.revision++; clearTimeout(this.timer); this.request?.unsubscribe();
    this.simulating = false; this.simulationResult = null; this.error = null; this.cdr.markForCheck();
  }
  edit(key: string, value: any): void { this.params[key] = value; this.invalidate(); this.soon(); }
  editQuota(value: number): void { this.quota = value; this.invalidate(); this.soon(); }
  /** One question once the slider rests, not one for every step. Never on the server. */
  private soon(wait = 250): void { if (typeof window !== 'undefined') { this.timer = setTimeout(() => this.runSimulation(), wait); } }
  runSimulation(): void {
    this.invalidate();
    const revision = this.revision;
    this.simulating = true;
    const body = { ...this.params, ...(this.params.circuit_breaker_enabled ? { circuit_breaker_slot_quota: this.quota } : {}) };
    this.request = this.api.simulate$(body).subscribe({
      next: r => { if (revision !== this.revision) { return; } this.simulationResult = this.last = r; this.simulating = false; this.cdr.markForCheck(); },
      error: () => { if (revision !== this.revision) { return; } this.simulationResult = this.last = null; this.simulating = false; this.error = $localize`:@@mempool.jam.that-did-not-work-check-the-numbers:That did not work. Check the numbers.`; this.cdr.markForCheck(); },
    });
  }
  ngOnDestroy(): void { this.invalidate(); this.network?.unsubscribe(); }
}
