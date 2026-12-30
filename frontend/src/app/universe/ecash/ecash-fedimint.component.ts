import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { EcashApiService, FedimintFederation } from './ecash.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { sourceOff } from '@app/universe/page-state/source-off';
import { ECASH_STYLES, EcashHeadComponent, EcashOffComponent, GuardiansComponent } from './ecash-look';

@Component({
  selector: 'app-ecash-fedimint',
  standalone: true,
  imports: [PageStateComponent, RelativeUrlPipe, CommonModule, RouterModule, EcashHeadComponent, EcashOffComponent, GuardiansComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-ecash-head heading="Fedimint groups" i18n-heading="@@mempool.fedis.fedimint-groups"></app-ecash-head>
      <app-page-state [loading]="loading" [error]="!off && error && say.weCouldNotLoadThis"></app-page-state>
      <app-ecash-off *ngIf="off" says="We do not list any group yet"></app-ecash-off>
      <p *ngIf="!loading && !error && !federations.length" class="mid quiet" i18n="@@mempool.fedis.no-group-yet">No group yet.</p>
      <ul class="cards">
        <li *ngFor="let f of federations">
          <div class="who"><img src="/resources/universe/brands/fedimint.png" width="52" height="52" alt=""><span><b>{{ f.name || say.noName }}</b></span></div>
          <app-guardians [need]="f.threshold" [of]="f.guardians_count"></app-guardians>
          <a class="btn btn-outline-primary" [routerLink]="['/ecash/fedimint' | relativeUrl, f.federation_id]"><ng-container i18n="@@mempool.upgrades.open">Open</ng-container><span class="visually-hidden"> {{ f.name }}</span></a>
        </li>
      </ul>
    </div>
  `,
  styles: [ECASH_STYLES],
})
export class EcashFedimintComponent implements OnInit, OnDestroy {
  /** Words the page switches between. */
  readonly say = {
    weCouldNotLoadThis: $localize`:@@mempool.mint.we-could-not-load-this:We could not load this.`,
    noName: $localize`:@@mempool.stake-who.no-name:No name`,
  };
  federations: FedimintFederation[] = [];
  loading = true;
  error: string | null = null;
  /** The server has no source for this, which is not a failed read. */
  off = false;
  private sub = new Subscription();

  constructor(
    private api: EcashApiService,
    private cd: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.sub.add(
      this.api.getFedimintFederations$().subscribe({
        next: data => {
          this.federations = data;
          this.loading = false;
          this.cd.markForCheck();
        },
        error: err => { this.off = sourceOff(err);
          this.error = err?.error?.error || err?.message || 'Failed to load Fedimint federations';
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
