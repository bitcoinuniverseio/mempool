import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

/**
 * The proof bytecode inspector.
 *
 * The revision this replaces rendered a fixed four-step operation stack, ending
 * in "Block 864201 Merkle Root Validated", with no proof loaded and no decoder
 * anywhere in the page. Whatever a reader pasted, they saw those four steps. A
 * decompiler that decompiles nothing says so.
 */
@Component({
  selector: 'app-opentimestamps-inspect',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule, FormsModule],
  template: `
    <div class="container-xl py-4">
      <div class="d-flex justify-content-between align-items-center mb-4 pb-2 border-bottom">
        <div>
          <h1 class="h2 mb-1">Inspect a timestamp</h1>
          <p class="text-muted mb-0">See what a timestamp proof contains.</p>
        </div>
        <a [routerLink]="'/tools/timestamp' | relativeUrl" class="btn btn-outline-secondary btn-sm">Back</a>
      </div>

      <p class="text-muted" role="status">Not available right now.</p>
    </div>
  `
})
export class OpenTimestampsInspectComponent {}
