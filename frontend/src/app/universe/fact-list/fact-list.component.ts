import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Fact, factsOf } from './fact-list';

/** Any record from a service, shown as a tidy list of labels and values. */
@Component({
  selector: 'app-fact-list',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-container *ngTemplateOutlet="list; context: { $implicit: facts }"></ng-container>
    <ng-template #list let-items>
      <dl class="facts">
        <div class="fact" *ngFor="let fact of items">
          <dt *ngIf="fact.label">{{ fact.label }}</dt>
          <dd *ngIf="fact.text !== null" [class.code]="fact.code">{{ fact.text }}</dd>
          <dd *ngIf="fact.text === null" class="nested">
            <ng-container *ngFor="let group of fact.groups">
              <ng-container *ngTemplateOutlet="list; context: { $implicit: group }"></ng-container>
            </ng-container>
          </dd>
        </div>
      </dl>
    </ng-template>
  `,
  styles: [`
    :host {
      background: var(--u-surface-raised);
      border: 1px solid var(--u-border);
      border-radius: var(--u-radius-lg);
      display: block;
      margin-bottom: var(--u-space-4);
      padding: var(--u-space-2) var(--u-space-4);
    }

    .facts {
      margin: 0;
    }

    .fact {
      display: grid;
      gap: 0 var(--u-space-4);
      grid-template-columns: minmax(120px, 220px) minmax(0, 1fr);
      padding: var(--u-space-3) 0;
    }

    .fact + .fact {
      border-top: 1px solid var(--u-border);
    }

    dt {
      color: var(--u-text-muted);
      font-size: 0.85rem;
      font-weight: 400;
    }

    dd {
      font-weight: 600;
      margin: 0;
      overflow-wrap: anywhere;
    }

    dd.code {
      font-family: var(--u-font-data);
      font-size: 0.85rem;
      font-weight: 400;
    }

    dd.nested {
      font-weight: 400;
      grid-column: 1 / -1;
      padding-left: var(--u-space-3);
    }

    @media (max-width: 575.98px) {
      .fact {
        grid-template-columns: minmax(0, 1fr);
      }
    }
  `],
})
export class FactListComponent {
  facts: Fact[] = [];

  @Input() set record(value: unknown) {
    this.facts = factsOf(value);
  }
}
