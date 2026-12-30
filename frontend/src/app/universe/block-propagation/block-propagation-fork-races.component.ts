import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription, of } from 'rxjs';
import { BlockPropagationApiService } from './block-propagation.service';
import { ForkRaceRecord } from './block-propagation.models';
import { RelayPageComponent, branchFate, branchWord } from './relay-page';
import { watchPropagation } from './propagation-load';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-block-propagation-fork-races', standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule, RelayPageComponent],
  styleUrls: ['./relay-page.scss'],
  template: `
    <app-relay-page heading="Block races" i18n-heading="@@mempool.races.block-races" [loading]="loading" [error]="loadError" [off]="off" (retry)="load()">
      <ng-container *ngIf="forkRaces">
        <p *ngIf="!forkRaces.length" class="none" i18n="@@mempool.races.no-races-seen">No races seen.</p>
        <ul><li *ngFor="let r of forkRaces"><a class="card" [routerLink]="['/network/fork-races' | relativeUrl, r.race_id]">
            <span><b i18n="@@mempool.snapshot.block-n">Block {{ r.divergence_height | number }}</b> · {{ r.discovered_at_utc | date:'MMM d, y' }}</span>
            <span class="fork"><span class="cube" aria-hidden="true"></span>
              <svg viewBox="0 0 48 112" preserveAspectRatio="none" aria-hidden="true"><path d="M0 56C28 56 20 26 48 26" /><path d="M0 56C28 56 20 86 48 86" /></svg>
              <span class="sides"><span *ngFor="let b of r.branches"><b>{{ b.mined_by_pool || say.poolNotKnown }}</b><span class="state" [class.good]="fate(r, b) === 'good'" [class.bad]="fate(r, b) === 'bad'">{{ word(r, b) }}</span></span></span>
            </span>
        </a></li></ul>
      </ng-container>
    </app-relay-page>
  `,
})
export class BlockPropagationForkRacesComponent implements OnInit, OnDestroy {
  /** Words the page switches between. */
  readonly say = {
    poolNotKnown: $localize`:@@mempool.race.pool-not-known:Pool not known`,
  };
  forkRaces: ForkRaceRecord[] | null = null;
  loading = false;
  loadError: string | null = null;
  off = false;
  readonly word = branchWord;
  readonly fate = branchFate;
  private request?: Subscription;
  constructor(private api: BlockPropagationApiService) {}
  ngOnInit(): void { this.load(); }
  load(): void {
    this.request?.unsubscribe();
    this.request = watchPropagation(this.api.networkChanged$ ?? of(''), () => this.api.getForkRaces$(), state => {
      this.forkRaces = state.value; this.loading = state.loading; this.loadError = state.error; this.off = state.off;
    });
  }
  ngOnDestroy(): void { this.request?.unsubscribe(); }
}
