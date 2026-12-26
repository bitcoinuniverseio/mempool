import { Component } from '@angular/core';
import { SubmissionEvidenceComponent } from './submission-evidence.component';
@Component({
  selector: 'app-private-submission-overview',
  standalone: true,
  imports: [SubmissionEvidenceComponent],
  template:
    '<app-submission-evidence view="overview" title="Is my payment stuck?"></app-submission-evidence>',
})
export class PrivateSubmissionOverviewComponent {}
