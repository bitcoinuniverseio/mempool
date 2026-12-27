import {Component,OnDestroy,ChangeDetectionStrategy,ChangeDetectorRef} from '@angular/core';
import {CommonModule} from '@angular/common';
import {FormsModule} from '@angular/forms';
import {inspectCashu,inspectFedimint,CashuInspection,FedimintInspection} from './ecash-inspection';
import {ECASH_REFERENCE} from './ecash-reference-fixtures';
import { ECASH_STYLES, EcashHeadComponent, hostOf, worth } from './ecash-look';

@Component({
  selector: 'app-ecash-inspect',
  standalone: true,
  imports: [CommonModule, FormsModule, EcashHeadComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-ecash-head heading="Check my ecash" i18n-heading="@@mempool.ecash-check.check-my-ecash"></app-ecash-head>
      <section class="panel">
        <form (ngSubmit)="inspect()">
          <label for="rawTokenInput" i18n="@@mempool.ecash-check.paste-your-ecash-or-invitation">Paste your ecash or invitation</label>
          <textarea id="rawTokenInput" class="form-control" rows="4" name="rawInput" [(ngModel)]="rawInput" (ngModelChange)="clear()" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="65536" aria-describedby="rawTokenHelp"></textarea>
          <p id="rawTokenHelp" class="lock"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10" width="14" height="10" rx="2.500" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg><ng-container i18n="@@mempool.ecash-check.it-never-leaves-this-device">It never leaves this device.</ng-container></p>
          <div class="go"><button type="submit" class="btn btn-primary" [disabled]="!rawInput.trim()" i18n="@@mempool.common.check">Check</button><button *ngIf="rawInput" type="button" class="btn btn-outline-primary" (click)="reset()" i18n="@@mempool.common.clear">Clear</button><button *ngIf="!rawInput" type="button" class="btn btn-outline-primary" (click)="loadDemoCashu()" i18n="@@mempool.paylink.example">Example</button></div>
        </form>
      </section>
      <section *ngIf="errorMessage" class="panel" role="alert"><p><b>{{ errorMessage }}</b></p></section>
      <div aria-live="polite">
        <section *ngIf="cashuResult as result" class="panel">
          <span *ngIf="sample" class="u-sample-badge" i18n="@@mempool.swap.sample">Sample data</span>
          <div class="note"><img src="/resources/universe/brands/cashu.png" width="48" height="48" alt=""><strong>{{ worth(result.total_amount, result.unit) }}</strong></div>
          <p><ng-container i18n="@@mempool.ecash-check.kept-by">Kept by</ng-container>&ngsp;<b *ngFor="let mint of result.mints; let last = last">{{ host(mint) }}{{ last ? '' : ', ' }}</b></p>
          <p class="warn"><b i18n="@@mempool.ecash-check.it-may-already-be-spent">It may already be spent.</b><br><ng-container i18n="@@mempool.ecash-check.take-it-into-your-own-wallet-befor">Take it into your own wallet before you give anything for it.</ng-container></p>
          <details><summary i18n="@@mempool.common.details">Details</summary><dl class="keys"><dt i18n="@@mempool.ecash-check.pieces">Pieces</dt><dd>{{ result.proofs_count }}</dd><dt i18n="@@mempool.ark.format">Format</dt><dd>{{ result.version }}</dd><dt i18n="@@mempool.ecash-check.mint">Mint</dt><dd *ngFor="let mint of result.mints">{{ mint }}</dd><dt i18n="@@mempool.ecash-check.made-with">Made with</dt><dd *ngFor="let id of result.keysets">{{ id }}</dd></dl></details>
        </section>
        <section *ngIf="fedimintResult as result" class="panel">
          <span *ngIf="sample" class="u-sample-badge" i18n="@@mempool.swap.sample">Sample data</span>
          <img src="/resources/universe/brands/fedimint.png" width="64" height="64" alt="">
          <h2 i18n="@@mempool.ecash-check.an-invitation-to-a-group">An invitation to a group</h2>
          <p><ng-container i18n="@@mempool.silent.from">From</ng-container>&ngsp;<b *ngFor="let endpoint of result.endpoints; let last = last">{{ host(endpoint) }}{{ last ? '' : ', ' }}</b></p>
          <p class="warn"><b i18n="@@mempool.ecash-check.the-group-will-keep-your-bitcoin">The group will keep your bitcoin.</b><br><ng-container i18n="@@mempool.ecash-check.join-only-if-you-trust-it-we-did-n">Join only if you trust it. We did not contact it.</ng-container></p>
          <details><summary i18n="@@mempool.common.details">Details</summary><dl class="keys"><dt i18n="@@mempool.asset.group">Group</dt><dd>{{ result.federation_id }}</dd><dt i18n="@@mempool.ecash-check.servers-in-this-invitation">Servers in this invitation</dt><dd>{{ result.peers_count }}</dd></dl></details>
        </section>
      </div>
      <p *ngIf="!rawInput" class="other"><button type="button" class="btn btn-link" (click)="loadDemoFedimint()" i18n="@@mempool.ecash-check.try-an-invitation">Try an invitation</button></p>
    </div>
  `,
  styles: [ECASH_STYLES, `
    form { display: grid; gap: 12px; text-align: left; width: 100%; }
    label { font-size: 1.1rem; font-weight: 700; margin: 0; }
    .go { display: flex; flex-wrap: wrap; gap: 12px; }
    .go .btn { flex: 1 1 9rem; }
    .lock { align-items: center; color: var(--u-text-secondary); display: flex; gap: 8px; }
    .lock svg { fill: none; flex: none; height: 22px; stroke: currentColor; stroke-width: 1.800; width: 22px; }
    .note { align-items: center; background: var(--u-brand-subtle); border: 3px solid var(--u-brand); border-radius: 16px; display: flex; flex-wrap: wrap; gap: 12px 16px; justify-content: center; max-width: 440px; padding: 24px 16px; width: 100%; }
    .note strong { font-size: clamp(1.6rem, 8vw, 2.4rem); line-height: 1.15; min-width: 0; overflow-wrap: anywhere; }
    .panel p { overflow-wrap: anywhere; }
    .warn { background: var(--u-surface-inset); border-radius: var(--u-radius-md); padding: 16px; width: 100%; }
    img { border-radius: 14px; }
    .other { text-align: center; }
    .btn-link { color: var(--u-text-primary); text-decoration: underline; }
  `],
})
export class EcashInspectComponent implements OnDestroy {
 readonly worth=worth;readonly host=hostOf;
 rawInput='';sample=false;errorMessage:string|null=null;cashuResult:CashuInspection|null=null;fedimintResult:FedimintInspection|null=null;private destroyed=false;
 constructor(private cd:ChangeDetectorRef){}
 clear():void{this.sample=false;this.errorMessage=null;this.cashuResult=null;this.fedimintResult=null;}
 reset():void{this.clear();this.rawInput='';this.cd.markForCheck();}
 ngOnDestroy():void{this.destroyed=true;this.clear();this.rawInput='';}
 private example(input:string):void{this.rawInput=input;this.inspect();this.sample=true;}
 loadDemoCashu():void{this.example(ECASH_REFERENCE.cashu_v3);}
 loadDemoCashuV4():void{this.example(ECASH_REFERENCE.cashu_v4);}
 loadDemoFedimint():void{this.example(ECASH_REFERENCE.fedimint);}
 inspect():void{if(this.destroyed)return;this.clear();const input=this.rawInput.trim();if(!input)return;try{if(input.startsWith('cashu'))this.cashuResult=inspectCashu(input);else if(/^fed11|^fedimint/i.test(input))this.fedimintResult=inspectFedimint(input);else throw Error();}catch{this.errorMessage='Could not read this. Copy all of it and paste again.';}this.cd.markForCheck();}
}
