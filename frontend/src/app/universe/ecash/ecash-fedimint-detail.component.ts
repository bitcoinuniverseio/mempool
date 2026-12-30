import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef, Optional } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, ActivatedRoute } from '@angular/router';
import { Subscription, combineLatest, of, startWith } from 'rxjs';
import { StateService } from '@app/services/state.service';
import { EcashApiService, FedimintFederation } from './ecash.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { sourceOff } from '@app/universe/page-state/source-off';
import { ECASH_STYLES, EcashHeadComponent, EcashOffComponent, GuardiansComponent } from './ecash-look';

@Component({
  selector: 'app-ecash-fedimint-detail',
  standalone: true,
  imports: [PageStateComponent, RelativeUrlPipe, CommonModule, RouterModule, EcashHeadComponent, EcashOffComponent, GuardiansComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-ecash-head [heading]="federation?.name || say.fedimintGroup"></app-ecash-head>
      <app-page-state [loading]="loading" [error]="!off && error && say.weCouldNotLoadThis"></app-page-state>
      <app-ecash-off *ngIf="off" says="We do not watch this group yet"></app-ecash-off>
      <section *ngIf="!loading && federation as f" class="panel">
        <img src="/resources/universe/brands/fedimint.png" width="64" height="64" alt="">
        <app-guardians [need]="f.threshold" [of]="f.guardians_count"></app-guardians>
        <p *ngIf="f.modules?.includes('ln')" class="good" i18n="@@mempool.fedi.can-pay-over-lightning">Can pay over Lightning</p>
        <p class="quiet" i18n="@@mempool.fedi.this-group-keeps-the-bitcoin-join">This group keeps the bitcoin. Join only if you trust it.</p>
        <a class="btn btn-primary" [routerLink]="'/ecash/inspect' | relativeUrl" i18n="@@mempool.fedi.check-an-invitation">Check an invitation</a>
        <details><summary i18n="@@mempool.common.details">Details</summary><dl class="keys"><dt i18n="@@mempool.fedi.group">Group</dt><dd>{{ f.federation_id }}</dd><dt i18n="@@mempool.fedi.last-step">Last step</dt><dd>{{ f.current_epoch | number }}<ng-container *ngIf="f.last_epoch_at">, {{ f.last_epoch_at | date:'medium' }}</ng-container></dd></dl></details>
      </section>
    </div>
  `,
  styles: [ECASH_STYLES, `
    img { border-radius: var(--u-radius-sm); }
  `],
})
export class EcashFedimintDetailComponent implements OnInit, OnDestroy {
  /** Words the page switches between. */
  readonly say = {
    fedimintGroup: $localize`:@@mempool.fedi.fedimint-group:Fedimint group`,
    weCouldNotLoadThis: $localize`:@@mempool.mint.we-could-not-load-this:We could not load this.`,
  };
  federation: FedimintFederation | null = null;
  loading = true;
  error: string | null = null;
  /** The server has no source for this, which is not a failed read. */
  off = false;
  private sub?: Subscription;private request?:Subscription;

  constructor(
    private route: ActivatedRoute,
    private api: EcashApiService,
    private cd: ChangeDetectorRef,
    @Optional() private state: StateService = null
  ) {}

  ngOnInit(): void {
    this.sub=combineLatest([this.route.paramMap,(this.state ? this.state.networkChanged$.pipe(startWith(null)) : of(null))]).subscribe(([params])=>{
      this.request?.unsubscribe();this.federation=null;this.error=null;this.off=false;this.loading=false;
      const id=params.get('federationId');
      if(!id){this.error='Missing requested identifier.';this.cd.markForCheck();return;}
      this.loading=true;this.cd.markForCheck();
      this.request=this.api.getFedimintFederationById$(id).subscribe({next:data=>{
        this.loading=false;
        if(!data||data.federation_id!==id){this.error='Response does not match the requested identifier.';}
        else this.federation=data;
        this.cd.markForCheck();
      },error: err => { this.off = sourceOff(err);this.loading=false;this.error=err?.error?.error||'Source unavailable; no observation established.';this.cd.markForCheck();}});
    });
  }
  ngOnDestroy(): void {this.sub?.unsubscribe();this.request?.unsubscribe();this.federation=null;this.loading=false;}
}
