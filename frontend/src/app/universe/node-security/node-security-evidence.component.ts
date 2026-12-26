import { FactListComponent } from '@app/universe/fact-list/fact-list.component';
import {
  Component,
  Inject,
  ChangeDetectorRef,
  Input,
  OnInit,
  OnDestroy,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { combineLatest, Observable, of, Subscription } from 'rxjs';
import { catchError, map, startWith, switchMap } from 'rxjs/operators';
import { NodeSecurityApiService } from './node-security.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { sourceOff } from '@app/universe/page-state/source-off';
import { NODE_SAFE_STYLES, NodeSafeHeadComponent, NodeSafeOffComponent, exposureSays, ordersFrom, seriousSays, supportSays, webLink } from './node-security-look';
export const securityError = (_e?: any): string => $localize`:@@mempool.common.off:Not available right now.`;
@Component({
  selector: 'app-node-security-evidence',
  standalone: true,
  imports: [CommonModule, RouterModule, RelativeUrlPipe, FactListComponent, PageStateComponent, NodeSafeHeadComponent, NodeSafeOffComponent],
  templateUrl: './node-security-evidence.component.html',
  styles: [NODE_SAFE_STYLES, `
    .steps svg { background: var(--u-brand-subtle); border-radius: var(--u-radius-md); color: var(--u-brand); fill: none; height: 72px; padding: 12px; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 3; width: 72px; }
    .pair { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); width: 100%; }
    .pair b { overflow-wrap: anywhere; }
    app-fact-list { display: block; text-align: left; }
  `],
})
export class NodeSecurityEvidenceComponent implements OnInit, OnDestroy {
  @Input() view = 'overview';
  @Input() title = 'Node security';
  vm: any = { loading: true };
  exposures: any = null;
  private sub = new Subscription();
  readonly seriousSays = seriousSays;
  readonly exposureSays = exposureSays;
  readonly supportSays = supportSays;
  readonly ordersFrom = ordersFrom;
  readonly unknown = $localize`:@@mempool.node-safe.unknown:Not known`;
  readonly signedSays = (checked: unknown): string => checked === true ? $localize`:@@mempool.node-safe.signed:Signature confirmed` : checked === false ? $localize`:@@mempool.node-safe.signed-no:Signature not confirmed` : $localize`:@@mempool.node-safe.signed-unchecked:Signature not checked`;
  readonly reportSays = (status: unknown): string => status === 'pgp_verified' ? $localize`:@@mempool.node-safe.report-signed:The report is signed by the project.` : $localize`:@@mempool.node-safe.report-not:We did not confirm who signed the report.`;
  readonly webLink = webLink;
  constructor(
    @Inject(NodeSecurityApiService) public api: NodeSecurityApiService,
    @Inject(ActivatedRoute) private route: ActivatedRoute,
    @Inject(ChangeDetectorRef) private cdr: ChangeDetectorRef
  ) {}
  ngOnInit(): void {
    this.sub.add(
      combineLatest([this.api.network$, this.route.paramMap])
        .pipe(
          switchMap(([, params]) => {
            this.exposures = null;
            const id = params.get(
              this.view === 'node' ? 'nodeId' : 'advisoryId'
            );
            let request: Observable<any>;
            if (this.view === 'node' || this.view === 'advisory')
              request = id
                ? this.view === 'node'
                  ? this.api.getNode$(id)
                  : this.api.getAdvisory$(id)
                : of(null).pipe(
                    map(() => {
                      throw Error('A record identity is required.');
                    })
                  );
            else
              request =
                this.view === 'fleet'
                  ? this.api.getFleet$()
                  : this.view === 'advisories'
                    ? this.api.getAdvisories$()
                    : this.view === 'releases'
                      ? this.api.getReleases$()
                      : this.view === 'artifacts'
                        ? this.api.getArtifacts$()
                        : this.api.getOverview$();
            return request.pipe(
              map((data) => ({ data, loading: false })),
              catchError((e) =>
                of({ error: securityError(e), off: sourceOff(e), loading: false })
              ),
              startWith({ loading: true })
            );
          })
        )
        .subscribe((v) => {
          this.vm = v;
          this.cdr.markForCheck();
        })
    );
    if (this.view === 'node')
      this.sub.add(
        combineLatest([this.api.network$, this.route.paramMap])
          .pipe(
            switchMap(([, params]) => {
              const id = params.get('nodeId');
              return (id ? this.api.getNodeExposures$(id) : of(null)).pipe(
                map((data) => ({ data })),
                catchError((e) => of({ error: securityError(e) })),
                startWith(null)
              );
            })
          )
          .subscribe((v) => {
            this.exposures = v;
            this.cdr.markForCheck();
          })
      );
  }
  ngOnDestroy(): void {
    this.sub.unsubscribe();
  }
}
