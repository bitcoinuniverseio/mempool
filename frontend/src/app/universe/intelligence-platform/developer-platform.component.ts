import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { Subscription, Observable } from 'rxjs';
import { DeveloperUsageResult, IntelligenceApiService } from './intelligence-api.service';
import { OwnerKeyService } from './owner-key.service';

/** Scopes a key can be minted with; keys:manage is what lets a key mint others. */
export const KEY_SCOPES = ['read', 'watchlists', 'webhooks', 'queries', 'cases', 'knowledge', 'keys:manage', 'node:rpc'] as const;

const SCOPE_NAMES: Record<string, string> = {
  read: $localize`:@@mempool.dev-say.read:Read`, watchlists: $localize`:@@mempool.watch.title:Watch lists`, webhooks: $localize`:@@mempool.dev-say.alerts:Alerts`, queries: $localize`:@@mempool.dev-say.queries:Queries`, cases: $localize`:@@mempool.dev-say.cases:Cases`,
  knowledge: $localize`:@@mempool.dev-say.knowledge:Knowledge`, 'keys:manage': $localize`:@@mempool.dev-say.manage-keys:Manage keys`, 'node:rpc': $localize`:@@mempool.dev-say.ask-the-node:Ask the node`,
};

/**
 * The developer platform: an owner and its keys and webhooks.
 *
 * The owner is whoever holds the key stored in this browser. Creating an
 * owner returns its first key once; every later call is signed with it.
 * Usage is what this backend instance's in-memory ledger observed for the
 * owner's keys since it started: observed with counts, quota and latency,
 * or no-observations. A failed read is reported as unavailable, never as zero.
 */
@Component({
  selector: 'app-developer-platform',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './developer-platform.component.html',
  styleUrls: ['./developer-platform.component.scss'],
})
export class DeveloperPlatformComponent implements OnInit, OnDestroy {
  usedOn(day: string): string { return $localize`:@@mempool.dev-key.used:Used ${day}:day:`; }
  stopKey(name: string): string { return $localize`:@@mempool.dev-key.stop:Stop key ${name}:name:`; }
  sentTo(url: string): string { return $localize`:@@mempool.dev-key.sent:Show what was sent to ${url}:url:`; }
  /** Words the page switches between. */
  readonly txt = {
    copied: $localize`:@@mempool.common.copied:Copied`,
    copyKey: $localize`:@@mempool.dev-key.copy-key:Copy key`,
    getAKey: $localize`:@@mempool.dev-key.get-a-key:Get a key`,
    cancel: $localize`:@@mempool.dev-key.cancel:Cancel`,
    newKey: $localize`:@@mempool.dev-key.new-key:New key`,
    createKey: $localize`:@@mempool.dev-key.create-key:Create key`,
    neverUsed: $localize`:@@mempool.dev-key.never-used:Never used`,
    close: $localize`:@@mempool.dev-key.close:Close`,
    add: $localize`:@@mempool.dev-key.add:Add`,
    copySecret: $localize`:@@mempool.dev-key.copy-secret:Copy secret`,
    on: $localize`:@@mempool.watch.on:On`,
    off: $localize`:@@mempool.watch.off:Off`,
    delivered: $localize`:@@mempool.dev-key.delivered:Delivered`,
    failed: $localize`:@@mempool.dev-key.failed:Failed`,
  };
  keys: any[] = [];
  webhooks: any[] = [];
  attempts: Record<string, any[]> = {};
  usage: DeveloperUsageResult | null = null;
  usageError: string | null = null;
  loading = false;
  busy = false;
  loadError: string | null = null;
  ownerName = '';
  pastedKey = '';
  ownerId: string | null = null;
  generatedKeySecret: string | null = null;
  generatedWebhookSecret: string | null = null;
  showNewKeyForm = false;
  showNewWebhookForm = false;
  newKeyLabel = '';
  newWebhookUrl = '';
  readonly scopes = KEY_SCOPES;
  selectedScopes = new Set<string>(['read']);

  /** The key being stopped, or 'forget': both lose something for good. */
  confirming: string | null = null;
  copied: string | null = null;

  scopeName(scope: string): string { return SCOPE_NAMES[scope] ?? scope; }
  scopeNames(scopes: unknown): string { return Array.isArray(scopes) ? scopes.map((scope) => this.scopeName(String(scope))).join(', ') : ''; }
  limitOf(keyId: string): number | null {
    return this.usage?.quota?.keys?.find((key) => key.key_id === keyId)?.rate_limit_per_minute ?? null;
  }

  async copy(secret: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(secret);
      this.copied = secret;
    } catch { this.copied = null; /* The text stays on screen to select by hand. */ }
    this.cdr.markForCheck();
  }

  private subs: Subscription[] = [];
  private reads: Subscription[] = [];
  private keySubscription?:Subscription;
  private revision=0;private readRevision=0;private destroyed=false;
  webhookError:string|null=null;loadingWebhooks=false;
  private resetOwner():void {
    this.revision++;this.readRevision++;for(const sub of [...this.subs,...this.reads])sub.unsubscribe();this.subs=[];this.reads=[];
    this.keys=[];this.webhooks=[];this.attempts={};this.usage=null;this.ownerId=null;
    this.generatedKeySecret=null;this.generatedWebhookSecret=null;this.pastedKey='';this.confirming=null;this.copied=null;
    this.loading=false;this.loadingWebhooks=false;this.busy=false;this.loadError=null;this.webhookError=null;
    this.showNewKeyForm=false;this.showNewWebhookForm=false;this.newKeyLabel='';this.newWebhookUrl='';
  }
  private track(source:Observable<any>,observer:any,read=false):void {
    if(this.destroyed)return;const revision=this.revision,readRevision=this.readRevision,key=this.ownerKey.key;
    const current=()=>!this.destroyed&&revision===this.revision&&key===this.ownerKey.key&&(!read||readRevision===this.readRevision);
    const sub=source.subscribe({next:value=>{if(current())observer.next?.(value);},error:error=>{if(current())observer.error?.(error);}});
    if(!sub.closed){const bucket=read?this.reads:this.subs;bucket.push(sub);sub.add(()=>{const index=bucket.indexOf(sub);if(index>=0)bucket.splice(index,1);});}
  }
  private read(source:Observable<any>,observer:any):void {this.track(source,observer,true);}

  constructor(
    private api: IntelligenceApiService,
    private ownerKey: OwnerKeyService,
    private cdr: ChangeDetectorRef
  ) {}

  get hasKey(): boolean {
    return this.ownerKey.key !== null;
  }

  ngOnInit(): void {
    let key=this.ownerKey.key;this.keySubscription=this.ownerKey.key$.subscribe(value=>{if(value!==key){key=value;this.resetOwner();this.cdr.markForCheck();}});
    if (this.hasKey) { this.refresh(); }
  }

  private failure(err: any, _fallback: string): string {
    if (err?.status === 401) { return $localize`:@@mempool.dev-say.key-not-accepted-forget-it-and-use-a:Key not accepted. Forget it and use a valid key.`; }
    return $localize`:@@mempool.common.off:Not available right now.`;
  }

  refresh(): void {
    if(this.destroyed||!this.hasKey)return;this.readRevision++;for(const sub of [...this.reads])sub.unsubscribe();this.reads=[];this.keys=[];this.webhooks=[];this.usage=null;this.webhookError=null;this.loadingWebhooks=true;
    this.loading = true;
    this.loadError = null;
    this.read(this.api.getDeveloperKeys$(), {
      next: (res) => {
        if(!Array.isArray(res?.keys)){this.loadError="Invalid key registry response.";this.keys=[];}else this.keys=res.keys;
        this.ownerId = this.keys[0]?.owner_id ?? this.ownerId;
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: (err) => { this.loadError = this.failure(err, 'Failed to fetch developer keys'); this.loading = false; this.cdr.markForCheck(); },
    });
    this.read(this.api.getWebhooks$(), {
      next: (res) => { if(!Array.isArray(res?.webhooks)){this.webhookError="Not available right now.";this.webhooks=[];}else this.webhooks=res.webhooks;this.loadingWebhooks=false; this.cdr.markForCheck(); },
      error: () => { this.webhookError="Not available right now.";this.loadingWebhooks=false;this.webhooks = []; this.cdr.markForCheck(); },
    });
    // Usage is what the ledger observed, or no-observations; a failed read is unavailable, never zero.
    this.usageError = null;
    this.read(this.api.getDeveloperUsage$(), {
      next: (res) => {
        const observed = res?.state === 'observed' && !!res.usage;
        const absent = res?.state === 'no-observations';
        this.usage = observed || absent ? res : null;
        this.usageError = this.usage ? null : 'The usage response did not carry an observation state.';
        this.cdr.markForCheck();
      },
      error: (err) => { this.usage = null; this.usageError = this.failure(err, 'The usage ledger did not answer.'); this.cdr.markForCheck(); },
    });
  }

  createOwner(): void {
    if (this.destroyed || this.busy || !this.ownerName.trim()) { return; }
    this.busy = true;
    this.track(this.api.createOwner$(this.ownerName.trim()), {
      next: (res) => {
        this.busy = false;
        if (typeof res?.secret_key !== 'string'||!res.secret_key.startsWith('uip_live_')) { this.loadError = $localize`:@@mempool.dev-say.no-key-was-returned-try-again:No key was returned. Try again.`; this.cdr.markForCheck(); return; }
        if (typeof res.network !== 'string') { this.loadError = $localize`:@@mempool.dev-say.could-not-confirm-the-network-try-ag:Could not confirm the network. Try again.`; this.cdr.markForCheck(); return; }
        if (!this.ownerKey.set(res.secret_key, res.network)) { this.loadError = $localize`:@@mempool.dev-say.this-key-is-for-a-different-network:This key is for a different network.`; this.cdr.markForCheck(); return; }
        this.generatedKeySecret = res.secret_key;
        this.ownerId = res.owner_id ?? null;
        this.ownerName = '';
        this.refresh();
      },
      error: (err) => { this.busy = false; this.loadError = this.failure(err, 'Owner creation failed'); this.cdr.markForCheck(); },
    });
  }

  useKey(): void {
    if(this.destroyed)return;const key=this.pastedKey.trim();if(!key.startsWith('uip_live_'))return;this.resetOwner();
    this.ownerKey.set(key);
    this.pastedKey = '';
    this.refresh();
  }

  forgetKey(): void {
    this.resetOwner();this.ownerKey.clear();
    this.keys = [];
    this.webhooks = [];
    this.usage = null;
    this.ownerId = null;
    this.generatedKeySecret = null;
    this.generatedWebhookSecret = null;
    this.cdr.markForCheck();
  }

  toggleScope(scope: string): void {
    if (this.selectedScopes.has(scope)) { this.selectedScopes.delete(scope); } else { this.selectedScopes.add(scope); }
  }

  createKey(): void {
    if (this.destroyed || this.busy || !this.hasKey || !this.newKeyLabel.trim() || this.selectedScopes.size === 0) { return; }
    this.busy = true;
    this.track(this.api.generateDeveloperKey$(this.newKeyLabel.trim(), [...this.selectedScopes]), {
      next: (res) => {
        this.busy = false;
        if (typeof res?.secret_key !== 'string'||!res.secret_key.startsWith('uip_live_')) { this.loadError = $localize`:@@mempool.dev-say.no-key-was-returned-try-again:No key was returned. Try again.`; this.cdr.markForCheck(); return; }
        this.generatedKeySecret = res.secret_key;
        this.newKeyLabel = '';
        this.showNewKeyForm = false;
        this.refresh();
      },
      error: (err) => { this.busy = false; this.loadError = this.failure(err, 'Key creation failed'); this.cdr.markForCheck(); },
    });
  }

  revokeKey(keyId: string): void {
    if(this.destroyed||this.busy||!this.hasKey)return;
    this.busy = true;
    this.track(this.api.revokeDeveloperKey$(keyId), {
      next: () => { this.busy = false; this.refresh(); },
      error: (err) => { this.busy = false; this.loadError = this.failure(err, 'Revocation failed'); this.cdr.markForCheck(); },
    });
  }

  registerWebhook(): void {
    if(this.destroyed||this.busy||!this.hasKey||!this.newWebhookUrl.trim().startsWith('https://'))return;
    this.busy = true;
    this.track(this.api.registerWebhook$(this.newWebhookUrl.trim(), ['watchlist.notification']), {
      next: (res) => {
        this.busy = false;
        this.generatedWebhookSecret = typeof res?.signing_secret === 'string' ? res.signing_secret : null;
        this.newWebhookUrl = '';
        this.refresh();
      },
      error: (err) => { this.busy = false; this.loadError = this.failure(err, 'Webhook registration failed'); this.cdr.markForCheck(); },
    });
  }

  loadAttempts(webhookId: string): void {
    if(this.destroyed||!this.hasKey)return;
    this.track(this.api.getWebhookAttempts$(webhookId), {
      next: (res) => { this.attempts = { ...this.attempts, [webhookId]: res?.attempts || [] }; this.cdr.markForCheck(); },
      error: (err) => { this.loadError = this.failure(err, 'Failed to fetch delivery attempts'); this.cdr.markForCheck(); },
    });
  }

  ngOnDestroy(): void {
    this.destroyed=true;this.keySubscription?.unsubscribe();this.resetOwner();
  }
}
