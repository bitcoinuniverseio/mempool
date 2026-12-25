import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { Subscription } from 'rxjs';
import { LightningReliabilityApiService, LightningNodeReliability } from './lightning-reliability.service';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { LIGHTNING_STYLES, LightningHeadComponent, LightningOffComponent, ShareRingComponent } from './lightning-look';

@Component({
  selector: 'app-lightning-node-reliability',
  standalone: true,
  imports: [PageStateComponent, CommonModule, LightningHeadComponent, LightningOffComponent, ShareRingComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-lightning-head [heading]="node?.alias || 'Lightning node'"></app-lightning-head>
      <app-page-state *ngIf="loading" [loading]="true"></app-page-state>
      <app-lightning-off *ngIf="!loading && !node" says="We do not watch this node yet"></app-lightning-off>
      <ng-container *ngIf="!loading && node">
        <section class="panel">
          <app-share-ring [value]="node.uptime_30d_percentage" label="online, 30 days"></app-share-ring>
          <details><summary>Node key</summary><code>{{ node.node_pubkey }}</code></details>
        </section>
        <ng-container *ngIf="node.probes?.length">
          <h2 class="mid">Does it answer?</h2>
          <ul class="rows">
            <li *ngFor="let p of node.probes"><b>{{ place(p.sensor_region) }}</b><span [class.good]="p.handshake_success" [class.bad]="!p.handshake_success">{{ p.handshake_success ? 'Yes, in ' + p.latency_ms + ' ms' : 'No answer' }}</span></li>
          </ul>
        </ng-container>
      </ng-container>
    </div>
  `,
  styles: [LIGHTNING_STYLES],
})
export class LightningNodeReliabilityComponent implements OnInit, OnDestroy {
  node: LightningNodeReliability | null = null;
  loading = true;
  error: string | null = null;
  /** 'us-east' reads as 'US East'. */
  place(region: string): string { return region.split(/[-_ ]+/).map(w => w.length <= 2 ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)).join(' '); }
  private sub = new Subscription();

  constructor(
    private route: ActivatedRoute,
    private api: LightningReliabilityApiService,
    private cd: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.sub.add(
      this.route.paramMap.subscribe(params => {
        const pubkey = params.get('publicKey');
        if (pubkey) {
          this.fetchNode(pubkey);
        }
      })
    );
  }

  private fetchNode(pubkey: string): void {
    this.loading = true; this.node = null; this.error = null;
    this.sub.add(
      this.api.getNodeReliability$(pubkey).subscribe({
        next: data => {
          this.node = data;
          this.loading = false;
          this.cd.markForCheck();
        },
        error: err => {
          this.error = 'Not available right now.';
          this.loading = false;
          this.cd.markForCheck();
        },
      })
    );
  }

  ngOnDestroy(): void {
    this.sub.unsubscribe();
  }
}
