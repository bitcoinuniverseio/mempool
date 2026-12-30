import { FormsModule } from '@angular/forms';
import { ArkPackageToolComponent } from './ark-package-tool.component';
import { Component, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ARK_STYLES, ArkFileComponent, ArkHeadComponent } from './ark-look';

@Component({
  selector: 'app-ark-vpack-translate',
  standalone: true,
  imports: [CommonModule, FormsModule, ArkPackageToolComponent, ArkHeadComponent, ArkFileComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-ark-head heading="Move a backup to another wallet" i18n-heading="@@mempool.ark.move"></app-ark-head>
      <section class="panel">
        <div class="field"><label for="ark-vpack-source-format" i18n="@@mempool.ark.from-wallet">My backup is from</label><select class="form-select" id="ark-vpack-source-format" [ngModel]="source" (ngModelChange)="from($event)"><option value="bark">Bark</option><option value="arkade">Arkade</option><option value="mvv" i18n="@@mempool.ark.shared">A shared file</option></select></div>
        <div class="field" *ngIf="source === 'mvv'"><label for="ark-vpack-target-format" i18n="@@mempool.ark.want-for">I want it for</label><select class="form-select" id="ark-vpack-target-format" [(ngModel)]="target"><option value="arkade">Arkade</option><option value="bark">Bark</option></select></div>
        <app-ark-file [(text)]="packageJson"></app-ark-file>
        <app-ark-package-tool class="wide" operation="dialects/translate" [label]="source === 'mvv' ? say.convert : say.share" [input]="requestJson" [hideInput]="true"></app-ark-package-tool>
      </section>
      <details class="rebuild"><summary i18n="@@mempool.ark.rebuild-parts">Rebuild a backup from its parts</summary><section class="panel"><app-ark-package-tool class="wide" label="Rebuild" i18n-label="@@mempool.ark.rebuild"></app-ark-package-tool></section></details>
    </div>
  `,
  styles: [ARK_STYLES, `
    .rebuild { display: block; margin: 0 auto; max-width: clamp(720px, 63.0857vw, 972px); }
  `],
})
export class ArkVpackTranslateComponent {
  /** Words the template chooses between. */
  readonly say = {
    convert: $localize`:@@mempool.ark.convert:Convert`,
    share: $localize`:@@mempool.ark.share:Make a shared file`,
  };
  /** A wallet file always becomes a shared one first; Bark and Arkade cannot read each other. */
  from(source: string): void { this.source = source; this.target = source === 'mvv' ? 'arkade' : 'mvv'; }
  source = 'bark'; target = 'mvv'; packageJson = '';
  get requestJson(): string {
    if (!this.packageJson.trim()) return '';
    try { return JSON.stringify({ source_dialect: this.source, target_dialect: this.target, package: JSON.parse(this.packageJson) }); }
    catch { return this.packageJson; }
  }
}
