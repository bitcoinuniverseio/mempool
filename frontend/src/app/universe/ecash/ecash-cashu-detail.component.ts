import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef, Optional } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, ActivatedRoute } from '@angular/router';
import { Subscription, combineLatest, of, startWith } from 'rxjs';
import { StateService } from '@app/services/state.service';
import { EcashApiService, CashuMint } from './ecash.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { sourceOff } from '@app/universe/page-state/source-off';
import { ECASH_STYLES, EcashHeadComponent, EcashOffComponent, MintCanComponent, hostOf } from './ecash-look';

@Component({
  selector: 'app-ecash-cashu-detail',
  standalone: true,
  imports: [PageStateComponent, RelativeUrlPipe, CommonModule, RouterModule, EcashHeadComponent, EcashOffComponent, MintCanComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-ecash-head [heading]="mint?.name || (mint ? host(mint.mint_url) : 'Cashu mint')"></app-ecash-head>
      <app-page-state [loading]="loading" [error]="!off && error && 'We could not load this.'"></app-page-state>
      <app-ecash-off *ngIf="off" says="We do not watch this mint yet"></app-ecash-off>
      <section *ngIf="!loading && mint as m" class="cards"><div>
          <div class="who"><img src="/resources/universe/brands/cashu.png" width="52" height="52" alt=""><span><b>{{ m.name || host(m.mint_url) }}</b><small *ngIf="m.name">{{ host(m.mint_url) }}</small></span></div>
          <p [class.good]="m.reachable === true" [class.bad]="m.reachable === false">{{ m.reachable === true ? 'Answers now' : m.reachable === false ? 'Not reached' : 'Not checked' }}</p>
          <app-mint-can [nuts]="m.nuts_supported"></app-mint-can>
          <p>Counts in: {{ units(m) }}</p>
          <p class="quiet">This mint keeps the bitcoin. Keep only small amounts here.</p>
          <a class="btn btn-primary" [routerLink]="'/ecash/inspect' | relativeUrl">Check my ecash</a>
          <details><summary>Details</summary><dl class="keys"><dt>Address</dt><dd>{{ m.mint_url }}</dd><dt>Last answer</dt><dd>{{ m.last_heartbeat ? (m.last_heartbeat | date:'medium') : 'Not known' }}</dd><ng-container *ngIf="m.keysets?.length"><dt>Money it made</dt><dd *ngFor="let k of m.keysets">{{ k.id }} ({{ k.unit }}, {{ k.active ? 'in use' : 'old' }})</dd></ng-container></dl></details>
      </div></section>
    </div>
  `,
  styles: [ECASH_STYLES],
})
export class EcashCashuDetailComponent implements OnInit, OnDestroy {
  mint: CashuMint | null = null;
  loading = true;
  error: string | null = null;
  /** The server has no source for this, which is not a failed read. */
  off = false;
  readonly host = hostOf;
  /** The currencies it still issues. */
  units(m: CashuMint): string {
    if (!Array.isArray(m.keysets)) { return 'Not known'; }
    const all = [...new Set(m.keysets.filter(k => k.active).map(k => k.unit === 'sat' ? 'bitcoin' : k.unit.toUpperCase()))];
    return all.length ? all.join(', ') : 'nothing now';
  }
  private sub?: Subscription;private request?:Subscription;

  constructor(
    private route: ActivatedRoute,
    private api: EcashApiService,
    private cd: ChangeDetectorRef,
    @Optional() private state: StateService = null
  ) {}

  ngOnInit(): void {
    this.sub=combineLatest([this.route.paramMap,(this.state ? this.state.networkChanged$.pipe(startWith(null)) : of(null))]).subscribe(([params])=>{
      this.request?.unsubscribe();this.mint=null;this.error=null;this.off=false;this.loading=false;
      const id=params.get('mintId');
      if(!id){this.error='Missing requested identifier.';this.cd.markForCheck();return;}
      this.loading=true;this.cd.markForCheck();
      this.request=this.api.getCashuMintById$(id).subscribe({next:data=>{
        this.loading=false;
        if(!data||data.mint_id!==id){this.error='Response does not match the requested identifier.';}
        else this.mint=data;
        this.cd.markForCheck();
      },error: err => { this.off = sourceOff(err);this.loading=false;this.error=err?.error?.error||'Source unavailable; no observation established.';this.cd.markForCheck();}});
    });
  }
  ngOnDestroy(): void {this.sub?.unsubscribe();this.request?.unsubscribe();this.mint=null;this.loading=false;}
}
