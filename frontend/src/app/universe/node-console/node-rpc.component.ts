import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { SeoService } from '@app/services/seo.service';
import { UniverseApiService } from '@app/universe/universe-api.service';
import { OwnerKeyService } from '@app/universe/intelligence-platform/owner-key.service';
import { FontAwesomeModule } from '@fortawesome/angular-fontawesome';
import { faKey, faSearch, faXmark } from '@fortawesome/free-solid-svg-icons';
import { RpcMethod, RpcParam, RpcResult } from './node-console.types';
import { firstArgumentProblem, groupByCategory } from './node-view';
import { boxProblem, findQuestions, headline, openAnswers, Question, questionFor, seenAt } from './node-picture';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

/**
 * Questions for the node, with the public answers already on the cards.
 *
 * The catalog is the allowlist itself, fetched from the server rather than
 * repeated here, so the page cannot claim a method the server would refuse
 * and cannot omit one it would accept.
 *
 * Arguments are checked here before they are sent, purely so a mistake is
 * reported next to the field that caused it. The server rechecks everything,
 * and the server is the authority.
 */
@Component({
  selector: 'app-node-rpc',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, FormsModule, RouterModule, FontAwesomeModule],
  templateUrl: './node-rpc.component.html',
  styleUrls: ['./node-picture.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NodeRpcComponent implements OnInit, OnDestroy {
  methods: RpcMethod[] = [];
  groups: { category: string; methods: RpcMethod[] }[] = [];
  /** Answers anyone can see, by method name. */
  open: Record<string, string> = {};
  query = '';

  selected: RpcMethod | null = null;
  /** One box per declared parameter, by position. */
  values: string[] = [];
  argumentProblem: { index: number; message: string } | null = null;

  result: RpcResult | null = null;
  resultJson = '';
  resultLine: string | null = null;
  error: string | null = null;
  callError: string | null = null;
  needsKey = false;
  running = false;
  loading = true;

  readonly searchIcon = faSearch;
  readonly closeIcon = faXmark;
  readonly keyIcon = faKey;

  private openSubscription: Subscription | null = null;
  private catalogSubscription: Subscription | null = null;
  private callSubscription: Subscription | null = null;

  constructor(
    private api: UniverseApiService,
    private seo: SeoService,
    private cd: ChangeDetectorRef,
    private ownerKey: OwnerKeyService,
  ) {}

  get hasOwnerKey(): boolean {
    return this.ownerKey.key !== null;
  }

  ngOnInit(): void {
    this.seo.setTitle($localize`:@@node.rpc.title2:Ask our Bitcoin node`);
    this.load();
  }

  load(): void {
    this.catalogSubscription?.unsubscribe();
    this.openSubscription?.unsubscribe();
    this.loading = true;
    this.error = null;
    // The cards work without these answers, so a failure here stays quiet.
    this.openSubscription = this.api.getNodeOverview$().subscribe({
      next: (overview) => { this.open = openAnswers(overview); this.cd.markForCheck(); },
      error: () => { this.open = {}; },
    });
    this.catalogSubscription = this.api.getRpcCatalog$().subscribe({
      next: (catalog) => {
        this.methods = catalog.methods;
        this.applyFilter();
        this.loading = false;
        this.cd.markForCheck();
      },
      error: () => {
        this.loading = false;
        this.error = $localize`:@@node.rpc.no-catalog2:The node is not answering right now.`;
        this.cd.markForCheck();
      },
    });
  }

  ngOnDestroy(): void {
    this.catalogSubscription?.unsubscribe();
    this.openSubscription?.unsubscribe();
    this.callSubscription?.unsubscribe();
  }

  applyFilter(): void {
    this.groups = groupByCategory(findQuestions(this.methods, this.query));
  }

  /** One tap opens a card, and asks at once when there is nothing to fill in. */
  toggle(method: RpcMethod): void {
    if (this.selected?.name === method.name) { this.clear(); return; }
    this.clear();
    this.selected = method;
    this.values = method.params.map(() => '');
    if (this.hasOwnerKey && !method.params.length) { this.run(); }
  }

  /** Closes the card and puts the keyboard back where it was opened. */
  close(): void {
    const name = this.selected?.name;
    this.clear();
    if (name) { document.getElementById('ask-' + name)?.focus(); }
  }

  run(): void {
    if (!this.selected) { return; }
    this.forget();
    this.argumentProblem = firstArgumentProblem(this.selected.params, this.values);
    if (this.argumentProblem) { return; }

    // Blank trailing arguments are dropped rather than sent as empty, because
    // the node reads them by position and an empty string is not an absence.
    const args: string[] = [];
    for (const value of this.values) {
      const trimmed = value.trim();
      if (!trimmed) { break; }
      args.push(trimmed);
    }

    this.running = true;
    this.callSubscription?.unsubscribe();
    this.callSubscription = this.api.callNodeRpc$(this.selected.name, args).subscribe({
      next: (result) => {
        this.result = result;
        this.resultLine = headline(result.method, result.result);
        this.resultJson = JSON.stringify(result.result, null, 2);
        this.running = false;
        this.cd.markForCheck();
      },
      error: (error) => {
        this.running = false;
        this.needsKey = error?.status === 401 || error?.status === 403;
        this.callError = this.needsKey
          ? $localize`:@@node.rpc.key-refused:This API key cannot ask the node.`
          : error?.status === 400
            ? $localize`:@@node.rpc.not-understood:The node could not use that. Check what you typed.`
            : $localize`:@@node.rpc.no-answer:No answer. Try again.`;
        this.cd.markForCheck();
      },
    });
  }

  clear(): void {
    this.callSubscription?.unsubscribe();
    this.running = false;
    this.selected = null;
    this.values = [];
    this.argumentProblem = null;
    this.forget();
  }

  private forget(): void {
    this.result = null;
    this.resultJson = '';
    this.resultLine = null;
    this.callError = null;
    this.needsKey = false;
  }

  question(method: RpcMethod): Question {
    return questionFor(method);
  }

  here(method: RpcMethod): string | null {
    return seenAt(method.name);
  }

  groupName(category: string): string {
    switch (category) {
      case 'chain': return $localize`:@@node.group.chain:Blocks`;
      case 'mempool': return $localize`:@@node.group.mempool:Waiting payments`;
      case 'network': return $localize`:@@node.group.network:Connections`;
      case 'mining': return $localize`:@@node.group.mining:Mining`;
      case 'decode': return $localize`:@@node.group.decode:Check something`;
      default: return category;
    }
  }

  boxName(param: RpcParam): string {
    return param.description.replace(/\.$/, '');
  }

  isNumber(param: RpcParam): boolean {
    return ['count', 'height', 'index'].includes(param.type);
  }

  problemFor(index: number): string | null {
    const param = this.selected?.params[index];
    return param && this.argumentProblem?.index === index ? boxProblem(param, this.values[index] ?? '') : null;
  }

  trackByName(_index: number, method: RpcMethod): string {
    return method.name;
  }

  trackByCategory(_index: number, group: { category: string }): string {
    return group.category;
  }

  trackByIndex(index: number): number {
    return index;
  }
}
