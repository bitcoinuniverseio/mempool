import { Component } from '@angular/core';
import { NodeSecurityEvidenceComponent } from './node-security-evidence.component';
@Component({
  selector: 'app-node-security-advisories',
  standalone: true,
  imports: [NodeSecurityEvidenceComponent],
  template:
    '<app-node-security-evidence view="advisories" title="Known problems" i18n-title="@@mempool.node-safe.known"></app-node-security-evidence>',
})
export class NodeSecurityAdvisoriesComponent {}
