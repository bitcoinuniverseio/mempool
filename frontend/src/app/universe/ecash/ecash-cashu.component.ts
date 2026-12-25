import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { EcashApiService, CashuMint } from './ecash.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { sourceOff } from '@app/universe/page-state/source-off';
import { ECASH_STYLES, EcashHeadComponent, EcashOffComponent, MintCanComponent, hostOf } from './ecash-look';

@Component({
  selector: 'app-ecash-cashu',
  standalone: true,
  imports: [PageStateComponent, RelativeUrlPipe, CommonModule, RouterModule, EcashHeadComponent, EcashOffComponent, MintCanComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-ecash-head heading="Cashu mints"></app-ecash-head>
      <app-page-state [loading]="loading" [error]="!off && error && 'We could not load this.'"></app-page-state>
      <app-ecash-off *ngIf="off" says="We do not list any mint yet"></app-ecash-off>
      <p *ngIf="!loading && !error && !mints.length" class="mid quiet">No mint yet.</p>
      <ul class="cards">
        <li *ngFor="let m of mints">
          <div class="who"><img src="/resources/universe/brands/cashu.png" width="52" height="52" alt=""><span><b>{{ m.name || host(m.mint_url) }}</b><small *ngIf="m.name">{{ host(m.mint_url) }}</small></span></div>
          <p [class.good]="m.reachable === true" [class.bad]="m.reachable === false">{{ m.reachable === true ? 'Answers now' : m.reachable === false ? 'Not reached' : 'Not checked' }}</p>
          <app-mint-can [nuts]="m.nuts_supported"></app-mint-can>
          <p>Counts in: {{ units(m) }}</p>
          <a class="btn btn-outline-primary" [routerLink]="['/ecash/cashu' | relativeUrl, m.mint_id]">Open<span class="visually-hidden"> {{ m.name || host(m.mint_url) }}</span></a>
        </li>
      </ul>
    </div>
  `,
  styles: [ECASH_STYLES],
})
export class EcashCashuComponent implements OnInit, OnDestroy {
  mints: CashuMint[] = [];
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
  private sub = new Subscription();

  constructor(
    private api: EcashApiService,
    private cd: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.sub.add(
      this.api.getCashuMints$().subscribe({
        next: data => {
          this.mints = data;
          this.loading = false;
          this.cd.markForCheck();
        },
        error: err => { this.off = sourceOff(err);
          this.error = err?.error?.error || err?.message || 'Failed to load Cashu mints';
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
