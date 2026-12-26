import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, ActivatedRoute } from '@angular/router';
import { Subscription, Subject, distinctUntilChanged, map, of, switchMap } from 'rxjs';
import { GlobalNetworkApiService, GlobalNetworkNodeDetail } from './global-network.service';
import { StateService } from '@app/services/state.service';
import { globalRead$ } from './global-network-observations';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { GLOBAL_STYLES, GlobalHeadComponent, lockSays, softwareOf } from './global-look';

@Component({
  selector: 'app-global-network-node-detail',
  standalone: true,
  imports: [PageStateComponent, RelativeUrlPipe, CommonModule, RouterModule, GlobalHeadComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-global-head heading="One connected node"></app-global-head>
      <app-page-state [loading]="loading" [error]="error" (retry)="retry()"></app-page-state>
      <section *ngIf="!loading && node as n" class="panel">
        <img *ngIf="software(n.user_agent).core" class="core" src="/resources/universe/brands/bitcoin-core.png" width="64" height="64" alt="">
        <div role="status"><h2>{{ software(n.user_agent).name }}</h2><p class="quiet address">{{ n.endpoint_id }}</p></div>
        <ul class="facts">
          <li><span>Connection</span><span [class.good]="n.transport_v2 === true">{{ lockSays(n.transport_v2) }}</span></li>
          <li><span>Answers in</span><span>{{ n.latency_ms !== null && n.latency_ms >= 0 ? (n.latency_ms | number:'1.0-0') + ' ms' : 'Not known' }}</span></li>
          <li><span>Passes payments on</span><span>{{ n.relay === null ? 'Not known' : n.relay ? 'Yes' : 'No' }}</span></li>
          <li><span>Blocks when it connected</span><span>{{ n.start_height === null ? 'Not known' : (n.start_height | number) }}</span></li>
        </ul>
        <a [routerLink]="'/network/global/nodes' | relativeUrl" class="btn btn-outline-primary">See all nodes</a>
        <details><summary>Details</summary><dl class="more"><dt>It says it runs</dt><dd>{{ n.user_agent || 'Not known' }}</dd><dt>Network</dt><dd>{{ n.chain_network }}, {{ n.network }}</dd><dt>First block</dt><dd>{{ n.genesis_hash }}</dd><dt>Services</dt><dd>{{ n.services_hex === null ? 'Not known' : '0x' + n.services_hex }}</dd><ng-container *ngIf="n.country_code"><dt>Country</dt><dd>{{ n.country_code }}</dd></ng-container><ng-container *ngIf="n.asn"><dt>Internet provider</dt><dd>AS{{ n.asn }}</dd></ng-container><dt>Seen at</dt><dd>{{ n.observed_at_utc | date:'medium' }}</dd><dt>Seen by</dt><dd>{{ n.scope }}</dd></dl></details>
      </section>
    </div>
  `,
  styles: [GLOBAL_STYLES, `
    .address { overflow-wrap: anywhere; }
  `],
})
export class GlobalNetworkNodeDetailComponent implements OnInit, OnDestroy {
  readonly software = softwareOf;
  readonly lockSays = lockSays;
  node: GlobalNetworkNodeDetail | null = null;
  loading = true;
  error: string | null = null;
  private sub = new Subscription();
  private retrySignal = new Subject<void>();
  constructor(private route: ActivatedRoute, private api: GlobalNetworkApiService, private cd: ChangeDetectorRef,
    private state: StateService | null = inject(StateService, { optional: true })) {}
  ngOnInit(): void {
    this.sub.add(this.route.paramMap.pipe(map(params => params.get('endpointId') || ''), distinctUntilChanged(),
      switchMap(endpoint => endpoint ? globalRead$(this.state, this.retrySignal, () => this.api.getNodeDetail$(endpoint))
        : of({ kind: 'error' as const, value: null, error: 'No peer endpoint was supplied.' }))).subscribe(result => {
      this.node = result.value; this.loading = result.kind === 'loading'; this.error = result.error; this.cd.markForCheck();
    }));
  }
  retry(): void { this.retrySignal.next(); }
  ngOnDestroy(): void { this.sub.unsubscribe(); this.retrySignal.complete(); }
}
