import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import type { Rule } from './script-words';

/** Who can spend, drawn as boxes inside boxes. */
@Component({
  selector: 'app-rule-tree', standalone: true, imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-template #node let-rule>
      <div class="group" *ngIf="rule.of; else leaf">
        <strong>{{ rule.text }}</strong>
        <ul><li *ngFor="let part of rule.of"><ng-container *ngTemplateOutlet="node; context: { $implicit: part }"></ng-container></li></ul>
      </div>
      <ng-template #leaf>
        <div class="leaf" [attr.title]="rule.full || null">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path *ngIf="rule.kind === 'key'" d="M12 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm0 0h9v4M17 12v3" />
            <path *ngIf="rule.kind === 'wait'" d="M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
            <path *ngIf="rule.kind === 'date'" d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4" />
            <path *ngIf="rule.kind === 'secret'" d="M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3" />
          </svg>
          <span>{{ rule.text }}</span>
        </div>
      </ng-template>
    </ng-template>
    <ng-container *ngTemplateOutlet="node; context: { $implicit: rule }"></ng-container>
  `,
  styles: [`
    :host { display: block; max-width: 480px; text-align: left; width: 100%; }
    .group { border: 2px solid var(--u-border-strong); border-radius: var(--u-radius-md); padding: 12px; }
    ul { display: grid; gap: 8px; list-style: none; margin: 8px 0 0; padding: 0; }
    .leaf { align-items: center; background: var(--u-brand-subtle); border-radius: var(--u-radius-md); color: var(--u-text-primary); display: flex; font-weight: 600; gap: 12px; min-height: 48px; padding: 8px 12px; }
    svg { fill: none; flex: none; height: 28px; stroke: var(--u-brand); stroke-linecap: round; stroke-linejoin: round; stroke-width: 2; width: 28px; }
  `],
})
export class RuleTreeComponent { @Input() rule!: Rule; }
