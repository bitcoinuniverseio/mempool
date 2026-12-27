import { ArkPackageToolComponent } from './ark-package-tool.component';
import { Component, ChangeDetectionStrategy } from '@angular/core';
import { RouterModule } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { ARK_STYLES, ArkHeadComponent, ArkPictureComponent } from './ark-look';

@Component({
  selector: 'app-ark-exit-simulate',
  standalone: true,
  imports: [ArkPackageToolComponent, RelativeUrlPipe, RouterModule, ArkHeadComponent, ArkPictureComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-ark-head heading="What does leaving Ark cost?" i18n-heading="@@mempool.ark.cost-ark"></app-ark-head>
      <section class="panel">
        <app-ark-picture></app-ark-picture>
        <app-ark-package-tool class="wide" operation="exit/simulate" label="Show the cost" i18n-label="@@mempool.ark.show-cost"></app-ark-package-tool>
      </section>
      <p class="other"><a [routerLink]="'/ark/exit' | relativeUrl" i18n="@@mempool.ark.get">Get my bitcoin out</a></p>
    </div>
  `,
  styles: [ARK_STYLES, `
    .other { text-align: center; }
    .other a { align-items: center; display: inline-flex; min-height: 44px; }
  `],
})
export class ArkExitSimulateComponent {}
