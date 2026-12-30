import { Component } from '@angular/core';
import { NodeSecurityEvidenceComponent } from './node-security-evidence.component';
@Component({
  selector: 'app-node-security-advisory-detail',
  standalone: true,
  imports: [NodeSecurityEvidenceComponent],
  template:
    '<app-node-security-evidence view="advisory" title="A known problem" i18n-title="@@mempool.node-safe.t-one-problem"></app-node-security-evidence>',
})
export class NodeSecurityAdvisoryDetailComponent {}
