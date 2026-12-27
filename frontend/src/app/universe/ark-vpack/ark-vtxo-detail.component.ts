import { Component, OnInit, OnDestroy, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, ActivatedRoute } from '@angular/router';
import { Observable, Subject, combineLatest, of } from 'rxjs';
import { catchError, map, startWith, switchMap, takeUntil, distinctUntilChanged } from 'rxjs/operators';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { StateService } from '@app/services/state.service';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { UniverseApiService } from '../universe-api.service';
import { ArkVtxo } from '../universe.types';

interface View { kind: 'loading' | 'error' | 'ready'; id: string; network: string; value?: ArkVtxo; error?: string; }
export function checkedVtxo(value: unknown, id: string, network: string): ArkVtxo {
  const v = value as ArkVtxo & { network?: string };
  if (!v || v.vtxoId !== id || v.network !== network || typeof v.batchId !== 'string' || !v.batchId ||
      typeof v.amountSats !== 'string' || !/^(0|[1-9][0-9]{0,15})$/.test(v.amountSats) || BigInt(v.amountSats) > 2100000000000000n ||
      !['spendable','settled','exiting','expired'].includes(v.status) ||
      ![v.timelockExpiryBlocks,v.treeDepth,v.treeIndex].every(n => Number.isSafeInteger(n) && n >= 0) ||
      ![v.userPubkey,v.aspPubkey].every(k => typeof k === 'string' && /^(?:02|03)?[0-9a-f]{64}$/i.test(k)) ||
      (v.exitTxid !== undefined && !/^[0-9a-f]{64}$/i.test(v.exitTxid))) throw Error('The VTXO response is malformed or not bound to this ID and network.');
  return v;
}
@Component({
  selector: 'app-ark-vtxo-detail',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule, PageStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4" *ngIf="vm$ | async as vm">
      <a class="back" [routerLink]="'/ark/vpack' | relativeUrl"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>Ark</a>
      <h1 i18n="@@mempool.ark.v-title">Ark coin</h1>
      <app-page-state [loading]="vm.kind === 'loading'" [error]="vm.error" (retry)="again$.next()"></app-page-state>
      <article *ngIf="vm.value as v">
        <img src="/resources/universe/brands/arkade.png" alt="" width="72" height="72">
        <strong>{{ +v.amountSats | number }} sats</strong>
        <p class="state" [class.good]="v.status === 'spendable'" [class.bad]="v.status === 'expired'"><span aria-hidden="true"></span>{{ states[v.status] }}</p>
        <a *ngIf="v.exitTxid" class="btn btn-primary" [routerLink]="['/tx/' | relativeUrl, v.exitTxid]" i18n="@@mempool.ark.v-exit">See it leave</a>
        <details><summary i18n="@@mempool.ark.v-more">More</summary><dl><dt i18n="@@mempool.ark.v-coin">Coin</dt><dd>{{ vm.id }}</dd><dt i18n="@@mempool.ark.round">Round</dt><dd>{{ v.batchId }}</dd><dt i18n="@@mempool.ark.v-expiry">Expiry (blocks)</dt><dd>{{ v.timelockExpiryBlocks | number }}</dd></dl></details>
        <p class="said" i18n="@@mempool.ark.v-said">The Ark provider says so. We have not checked it.</p>
      </article>
    </div>
  `,
  styles: [`
    .back { align-items: center; display: inline-flex; font-weight: 600; gap: 6px; min-height: 44px; }
    .back svg { fill: none; height: 20px; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 2.5; width: 20px; }
    h1 { font-size: clamp(1.6rem, 1rem + 2.3vw, 3rem); }
    article { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); display: flex; flex-direction: column; gap: 14px; margin-top: 16px; padding: 32px 16px; text-align: center; }
    img { border-radius: 18px; }
    strong { font-size: clamp(1.8rem, 8vw, 2.8rem); font-variant-numeric: tabular-nums; line-height: 1.1; }
    p { font-size: 1.1rem; margin: 0; }
    .state { align-items: center; display: inline-flex; gap: 10px; }
    .state span { background: var(--u-state-pending); border-radius: 50%; height: 14px; width: 14px; }
    .state.good span { background: var(--u-state-proven); }
    .state.bad span { background: var(--u-state-unavailable); }
    .btn { align-items: center; display: inline-flex; min-height: 48px; }
    details { max-width: 100%; }
    summary { align-items: center; cursor: pointer; display: flex; font-weight: 600; gap: 8px; justify-content: center; list-style: none; min-height: 44px; }
    summary::-webkit-details-marker { display: none; }
    summary::after { border: solid var(--u-brand); border-width: 0 2.5px 2.5px 0; content: ''; height: 10px; transform: translateY(-3px) rotate(45deg); width: 10px; }
    details[open] summary::after { transform: translateY(2px) rotate(-135deg); }
    dl { margin: 0; }
    dt { color: var(--u-text-secondary); font-weight: 400; }
    dd { overflow-wrap: anywhere; }
    .said { color: var(--u-text-secondary); font-size: 1rem; }
  `],
})
export class ArkVtxoDetailComponent implements OnInit, OnDestroy {
  vm$: Observable<View>;
  readonly again$ = new Subject<void>();
  readonly states: Record<string, string> = { spendable: $localize`:@@mempool.ark.v-ready:Ready to spend`, settled: $localize`:@@mempool.ark.v-settled:Settled on Bitcoin`, exiting: $localize`:@@mempool.ark.v-leaving:Leaving Ark`, expired: $localize`:@@mempool.ark.v-expired:Expired` };
  private readonly destroyed = new Subject<void>();
  constructor(private route: ActivatedRoute, private api: UniverseApiService, private state: StateService) {}
  ngOnInit(): void {
    this.vm$ = combineLatest([this.route.paramMap.pipe(map(p => p.get('vtxoId') || '')), this.state.networkChanged$.pipe(startWith(this.state.network),map(n => n || 'mainnet'),distinctUntilChanged()), this.again$.pipe(startWith(undefined))]).pipe(
      switchMap(([id, network]) => {
        if (!id || id.length > 256 || /[\s\p{Cc}]/u.test(id)) return of<View>({kind:'error',id,network,error:$localize`:@@mempool.ark.v-bad:This coin ID is not valid.`});
        return this.api.getArkVtxo$(id).pipe(map(value => ({kind:'ready',id,network,value:checkedVtxo(value,id,network)} as View)),
          catchError(e => of<View>({kind:'error',id,network,error:$localize`:@@mempool.common.off:Not available right now.`})),
          startWith<View>({kind:'loading',id,network}));
      }), takeUntil(this.destroyed));
  }
  ngOnDestroy(): void {this.destroyed.next();this.destroyed.complete();}
}
