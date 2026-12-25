import { Component, OnInit, OnDestroy } from '@angular/core';
import { Subscription, combineLatest } from 'rxjs';
import { CommonModule } from '@angular/common';
import { RouterModule, ActivatedRoute } from '@angular/router';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { CollaborativePrivacyApiService } from './collaborative-privacy.service';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-collaborative-privacy-round-detail',
  standalone: true,
  imports: [PageStateComponent, RelativeUrlPipe, CommonModule, RouterModule],
  template: `
    <div class="container-xl py-4">
      <ng-container *ngIf="!round">
        <h1 class="h2 text-center">Mix</h1>
        <app-page-state [loading]="loading" [error]="loadError && (loadError === noRound ? noRound : 'Not available right now.')"></app-page-state>
        <p class="text-center"><a class="btn btn-outline-secondary" [routerLink]="'/privacy/collaborative' | relativeUrl">Back to CoinJoin</a></p>
      </ng-container>
      <ng-container *ngIf="round"><div class="d-flex justify-content-between align-items-center mb-4 pb-2 border-bottom">
        <div>
          <h1 class="h2 mb-1">Round <span class="text-info font-monospace">{{ round.round_id }}</span></h1>
          <p class="text-muted mb-0">{{ round.protocol }} coordinated by {{ round.coordinator }}</p>
        </div>
        <a [routerLink]="'/privacy/collaborative' | relativeUrl" class="btn btn-outline-secondary btn-sm">Back</a>
      </div>

      <div class="row g-3 mb-4">
        <div class="col-md-3">
          <div class="card bg-dark border-secondary p-3 h-100">
            <div class="text-muted small text-uppercase">Crowd size</div>
            <div class="display-6 fw-bold text-success my-1">{{ round.anonymity_set }}</div>
            <div class="small text-muted">Equal outputs</div>
          </div>
        </div>
        <div class="col-md-3">
          <div class="card bg-dark border-secondary p-3 h-100">
            <div class="text-muted small text-uppercase">Entropy</div>
            <div class="display-6 fw-bold text-info my-1">{{ round.entropy_bits }} bits</div>
            <div class="small text-muted">How mixed it is</div>
          </div>
        </div>
        <div class="col-md-3">
          <div class="card bg-dark border-secondary p-3 h-100">
            <div class="text-muted small text-uppercase">Mixed</div>
            <div class="display-6 fw-bold text-light my-1">{{ round.total_btc }} BTC</div>
            <div class="small text-muted">Total in round</div>
          </div>
        </div>
        <div class="col-md-3">
          <div class="card bg-dark border-secondary p-3 h-100">
            <div class="text-muted small text-uppercase">Participants</div>
            <div class="display-6 fw-bold text-primary my-1">{{ round.inputs_count }} / {{ round.outputs_count }}</div>
            <div class="small text-muted">Inputs vs outputs</div>
          </div>
        </div>
      </div>

      <div class="card bg-dark border-secondary">
        <div class="card-header border-secondary">
          <h5 class="card-title mb-0">Transaction</h5>
        </div>
        <div class="card-body">
          <dl class="row mb-0">
            <dt class="col-sm-3 text-muted">Block</dt>
            <dd class="col-sm-9 fw-bold">{{ round.block_height }}</dd>

            <dt class="col-sm-3 text-muted">ID</dt>
            <dd class="col-sm-9 font-monospace text-break text-info">{{ round.txid }}</dd>

            <dt class="col-sm-3 text-muted">Fee rate</dt>
            <dd class="col-sm-9 text-warning font-monospace">{{ round.fee_rate_sat_vb }} sat/vB</dd>

            <dt class="col-sm-3 text-muted">Time</dt>
            <dd class="col-sm-9 text-muted font-monospace">{{ round.timestamp }}</dd>
          </dl>
        </div>
      </div>
      </ng-container>
    </div>
  `
})
export class CollaborativePrivacyRoundDetailComponent implements OnInit, OnDestroy {
  readonly noRound = 'No round in this link.';
  loading=false; private context?:Subscription; private request?:Subscription;
  ngOnDestroy():void {this.context?.unsubscribe();this.request?.unsubscribe();this.round=null;}
  public round: any = null;

  public loadError: string | null = null;

  constructor(
    private route: ActivatedRoute,
    private api: CollaborativePrivacyApiService
  ) {}

  public ngOnInit(): void {
    this.context=combineLatest([this.route.paramMap,this.api.networkChanged$]).subscribe(([params])=>{
      this.request?.unsubscribe();this.round=null;this.loadError=null;this.loading=false;
      const roundId=params.get('roundId');
      if(!roundId){this.loadError=this.noRound;return;}
      const network=this.api.network;this.loading=true;
      this.request=this.api.getRound$(roundId).subscribe({next:res=>{
        this.loading=false;
        if(!res || res.round_id!==roundId || res.network!==network){this.loadError='Not available right now.';return;}
        this.round=res;
      },error:err=>{this.loading=false;this.round=null;this.loadError=loadFailureMessage(classifyLoadFailure(err));}});
    });
  }
}
