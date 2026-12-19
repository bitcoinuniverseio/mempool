import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

/**
 * Git commit and tag attestations.
 *
 * The revision this replaces shipped two rows of invented attestations, each
 * badged "VERIFIED IN BITCOIN", one of them attributed to a named person, with
 * no request behind them and no proof anywhere. A page that badges a commit as
 * anchored in Bitcoin has to have checked one. This says it has nothing to show
 * until the attestation source exists.
 */
@Component({
  selector: 'app-opentimestamps-git',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule],
  template: `
    <div class="container-xl py-4">
      <div class="d-flex justify-content-between align-items-center mb-4 pb-2 border-bottom">
        <div>
          <h1 class="h2 mb-1">Timestamp a Git commit</h1>
          <p class="text-muted mb-0">Prove when a Git commit existed.</p>
        </div>
        <a [routerLink]="'/tools/timestamp' | relativeUrl" class="btn btn-outline-secondary btn-sm">Back</a>
      </div>

      <p class="text-muted" role="status">Not available right now.</p>
    </div>
  `
})
export class OpenTimestampsGitComponent {}
