import { Component } from '@angular/core';
import { NodeSecurityEvidenceComponent } from './node-security-evidence.component';
@Component({
  selector: 'app-node-security-overview',
  standalone: true,
  imports: [NodeSecurityEvidenceComponent],
  template:
    '<app-node-security-evidence view="overview" title="Is my node safe?" i18n-title="@@mempool.node-safe.t-safe"></app-node-security-evidence>',
})
export class NodeSecurityOverviewComponent {}
