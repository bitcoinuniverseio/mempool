import { Component } from '@angular/core';
import { SubmissionEvidenceComponent } from './submission-evidence.component';
@Component({
  selector: 'app-private-submission-ordering-block',
  standalone: true,
  imports: [SubmissionEvidenceComponent],
  template:
    '<app-submission-evidence view="block" title="Block order" i18n-title="@@mempool.stuck.t-order"></app-submission-evidence>',
})
export class PrivateSubmissionOrderingBlockComponent {}
