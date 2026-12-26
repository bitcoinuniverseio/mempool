import { ArkPackageToolComponent } from './ark-package-tool.component';
import { Component, ChangeDetectionStrategy } from '@angular/core';
import { RouterModule } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { ARK_STYLES, ArkHeadComponent, ArkPictureComponent } from './ark-look';

@Component({
  selector: 'app-ark-exit',
  standalone: true,
  imports: [ArkPackageToolComponent, RelativeUrlPipe, RouterModule, ArkHeadComponent, ArkPictureComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-ark-head heading="Get my bitcoin out"></app-ark-head>
      <section class="panel">
        <app-ark-picture></app-ark-picture>
        <app-ark-package-tool class="wide" operation="exit/plan" label="Make my plan"></app-ark-package-tool>
      </section>
      <p class="other"><a [routerLink]="'/ark/exit/simulate' | relativeUrl">What does leaving cost?</a></p>
    </div>
  `,
  styles: [ARK_STYLES, `
    .other { text-align: center; }
    .other a { align-items: center; display: inline-flex; min-height: 44px; }
  `],
})
export class ArkExitComponent {}
