import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef, Optional } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { Subscription, Observable } from 'rxjs';
import { StateService } from '@app/services/state.service';
import { IntelligenceApiService } from './intelligence-api.service';
import { OwnerKeyService } from './owner-key.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { descriptorScripts } from './watchlist-descriptor';
import { WatchlistLiveService } from './watchlist-live.service';
import { looksSecretLike } from '@app/universe/command-center/command-candidates';

export const ENTITY_TYPES = ['address', 'txid', 'outpoint', 'descriptor'] as const;
export const CONDITION_TYPES = ['confirmation', 'value_transfer', 'rbf_replacement', 'feerate_cross', 'reorg_displaced'] as const;

const KIND_NAMES: Record<string, string> = {
  address: 'Address', txid: 'Payment', outpoint: 'One output of a payment', descriptor: 'Wallet (descriptor)',
};
const CONDITIONS: Record<string, { name: string; icon: string }> = {
  confirmation: { name: 'It is confirmed', icon: 'M4 12.500l5 5L20 6.500' },
  value_transfer: { name: 'Money moves', icon: 'M4 8h14M14 4l4 4-4 4M20 16H6M10 12l-4 4 4 4' },
  rbf_replacement: { name: 'It is replaced', icon: 'M5 9a7.500 7.500 0 0 1 13.500-1.500M19 4v4h-4M19 15a7.500 7.500 0 0 1-13.500 1.500M5 20v-4h4' },
  feerate_cross: { name: 'Fees pass a level', icon: 'M4 18a8.500 8.500 0 1 1 16 0M12 17l4-6' },
  reorg_displaced: { name: 'It is undone', icon: 'M9 5 4 10l5 5M4 10h10a5.500 5.500 0 0 1 0 11h-3' },
};

/** What the pasted text is. A person can still choose another kind. */
export function detectKind(text: string): typeof ENTITY_TYPES[number] {
  const value = text.trim();
  if (/^[0-9a-f]{64}:\d+$/i.test(value)) { return 'outpoint'; }
  if (/^[0-9a-f]{64}$/i.test(value)) { return 'txid'; }
  if (/^[a-z_]+\(/i.test(value)) { return 'descriptor'; }
  return 'address';
}

/**
 * Watchlists for the owner whose key this browser holds. Everything shown
 * comes from the backend: the earlier revision offered a "sample watchlist"
 * that existed only in this component's state.
 */
@Component({
  selector: 'app-watchlists',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, RelativeUrlPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './watchlists.component.html',
  styleUrls: ['./watchlists.component.scss'],
})
export class WatchlistsComponent implements OnInit, OnDestroy {
  watchlists: any[] = [];
  webhooks: any[] = [];
  notifications: any[] = [];
  loading = false;
  busy = false;
  loadError: string | null = null;
  newName = '';
  readonly entityTypes = ENTITY_TYPES;
  readonly conditionTypes = CONDITION_TYPES;
  entityType: Record<string, string> = {};
  entityRaw: Record<string, string> = {};
  entityLabel: Record<string, string> = {};
  descriptorStart: Record<string, number> = {};
  descriptorCount: Record<string, number> = {};
  liveStatus = 'Live alerts off';
  ruleCondition: Record<string, string> = {};
  ruleThreshold: Record<string, number | null> = {};
  ruleChannel: Record<string, string> = {};
  ruleWebhook: Record<string, string> = {};

  private requests=new Map<string,Subscription>();private context=new Subscription();private revision=0;private destroyed=false;
  webhookError:string|null=null;notificationError:string|null=null;loadingNotifications=false;
  private reset():void {this.confirming=null;this.descriptorStart={};this.descriptorCount={};this.liveStatus='Live alerts off';this.revision++;for(const s of this.requests.values())s.unsubscribe();this.requests.clear();this.watchlists=[];this.webhooks=[];this.notifications=[];this.entityType={};this.entityRaw={};this.entityLabel={};this.ruleCondition={};this.ruleThreshold={};this.ruleChannel={};this.ruleWebhook={};this.newName='';this.loading=false;this.loadingNotifications=false;this.busy=false;this.loadError=null;this.webhookError=null;this.notificationError=null;}
  private track(slot:string,source:Observable<any>,observer:any):void {
    if(this.destroyed||!this.hasKey)return;this.requests.get(slot)?.unsubscribe();const revision=this.revision,key=this.ownerKey.key,network=this.state?.network;
    const current=()=>!this.destroyed&&revision===this.revision&&key===this.ownerKey.key&&network===this.state?.network;
    const sub=source.subscribe({next:v=>{if(current())observer.next?.(v);},error:e=>{if(current())observer.error?.(e);}});
    if(!sub.closed){this.requests.set(slot,sub);sub.add(()=>{if(this.requests.get(slot)===sub)this.requests.delete(slot);});}
  }
  private reload():void {if(this.hasKey&&!this.destroyed){this.load();this.loadWebhooks();this.loadNotifications();}}

  constructor(
    private api: IntelligenceApiService,
    private ownerKey: OwnerKeyService,
    private cdr: ChangeDetectorRef,
    @Optional() private state:StateService=null,
    @Optional() private live: WatchlistLiveService = null
  ) {}

  get hasKey(): boolean {
    return this.ownerKey.key !== null;
  }

  ngOnInit(): void {
    let key=this.ownerKey.key;this.context.add(this.ownerKey.key$?.subscribe(value=>{if(value!==key){key=value;this.reset();this.reload();this.cdr.markForCheck();}}));
    this.context.add(this.state?.networkChanged$.subscribe(()=>{this.reset();this.reload();this.cdr.markForCheck();}));this.reload();
    this.context.add(this.live?.stream().subscribe(update => {
      this.liveStatus = update.status;
      if (update.notification && this.hasKey) {
        const id = update.notification.notification_id;
        this.notifications = [update.notification, ...this.notifications.filter(row => row.notification_id !== id)].slice(0, 200);
      }
      this.cdr.markForCheck();
    }));
  }

  /** The list about to be deleted; its hashed addresses cannot be read back. */
  confirming: string | null = null;

  detect(watchlistId: string, text: string): void { this.entityType[watchlistId] = detectKind(text || ''); }

  /** Another alert starts without the amount typed for the last one. */
  pick(watchlistId: string): void { this.ruleThreshold[watchlistId] = null; }

  /** Why this text is not sent, or null. */
  refusal(text: string | undefined): string | null {
    const value = (text || '').trim();
    if (looksSecretLike(value)) { return 'This looks like a private key or seed phrase. It was not sent.'; }
    if (/^[a-z]pub[1-9A-HJ-NP-Za-km-z]{50,}$/.test(value)) { return 'To watch a wallet, paste its full descriptor.'; }
    return null;
  }
  kindName(kind: string): string { return KIND_NAMES[kind] ?? kind; }
  conditionName(condition: string): string { return CONDITIONS[condition]?.name ?? condition; }
  conditionIcon(condition: string): string { return CONDITIONS[condition]?.icon ?? CONDITIONS.confirmation.icon; }
  needsAmount(condition: string): boolean { return condition === 'value_transfer' || condition === 'feerate_cross'; }

  webhookLabel(webhookId: string | null): string {
    const hook = this.webhooks.find(w => w.webhook_id === webhookId);
    return hook ? hook.url : (webhookId || '');
  }

  loadWebhooks(): void {
    if(this.destroyed||!this.hasKey)return;this.webhooks=[];this.webhookError=null;
    this.track('webhooks',this.api.getWebhooks$(), {
      next: (res) => {
        if(!Array.isArray(res?.webhooks)){this.webhookError=$localize`:@@mempool.common.off:Not available right now.`;this.webhooks=[];}else this.webhooks=res.webhooks.filter((w:any)=>w.active===true);
        for (const wl of this.watchlists) { this.ruleWebhook[wl.watchlist_id] ||= this.webhooks[0]?.webhook_id || ''; }
        this.cdr.markForCheck();
      },
      error: () => { this.webhookError=$localize`:@@mempool.common.off:Not available right now.`;this.webhooks = []; this.cdr.markForCheck(); },
    });
  }

  removeEntity(watchlistId: string, entityId: string): void {
    this.run(this.api.deleteWatchlistEntity$(watchlistId, entityId), () => this.load());
  }

  removeRule(watchlistId: string, ruleId: string): void {
    this.run(this.api.deleteWatchlistRule$(watchlistId, ruleId), () => this.load());
  }

  private failure(err: any, _fallback: string): string {
    if (err?.status === 401) { return 'Key not accepted. Use a valid key from the developer page.'; }
    return $localize`:@@mempool.common.off:Not available right now.`;
  }

  load(): void {
    if(this.destroyed||!this.hasKey)return;this.watchlists=[];this.loadError=null;
    this.loading = true;
    this.track('watchlists',this.api.getWatchlists$(), {
      next: (res) => {
        if(!Array.isArray(res?.watchlists)){this.loading=false;this.loadError='Invalid watchlist response.';this.cdr.markForCheck();return;}this.watchlists=res.watchlists;
        for (const wl of this.watchlists) {
          this.entityType[wl.watchlist_id] ??= 'address';
          this.descriptorStart[wl.watchlist_id] ??= 0;
          this.descriptorCount[wl.watchlist_id] ??= 20;
          this.ruleCondition[wl.watchlist_id] ??= 'confirmation';
          this.ruleChannel[wl.watchlist_id] ??= 'in_app';
          this.ruleWebhook[wl.watchlist_id] ||= this.webhooks[0]?.webhook_id || '';
        }
        this.loading = false;
        this.loadError = null;
        this.cdr.markForCheck();
      },
      error: (err) => { this.loadError = this.failure(err, 'Failed to fetch watchlists'); this.loading = false; this.cdr.markForCheck(); },
    });
  }

  loadNotifications(): void {
    if(this.destroyed||!this.hasKey)return;this.notifications=[];this.notificationError=null;this.loadingNotifications=true;
    this.track('notifications',this.api.getWatchlistNotifications$(), {
      next: (res) => { this.loadingNotifications=false;if(!Array.isArray(res?.notifications)){this.notificationError='Invalid notification response.';this.notifications=[];}else this.notifications=res.notifications; this.cdr.markForCheck(); },
      error: (err) => { this.loadingNotifications=false;this.notificationError = this.failure(err, 'Failed to fetch notifications'); this.cdr.markForCheck(); },
    });
  }

  private run(observable: Observable<any>, after: () => void): void {
    if(this.destroyed||!this.hasKey||this.busy)return;this.busy = true;
    this.track('mutation',observable, {
      next: () => { this.busy = false; this.loadError = null; after(); },
      error: (err: any) => { this.busy = false; this.loadError = this.failure(err, 'The request failed'); this.cdr.markForCheck(); },
    });
  }

  create(): void {
    if (!this.newName.trim()) { return; }
    this.run(this.api.createWatchlist$(this.newName.trim()), () => { this.newName = ''; this.load(); });
  }

  remove(watchlistId: string): void {
    this.run(this.api.deleteWatchlist$(watchlistId), () => this.load());
  }

  /**
   * IMPLEMENTATION-HANDOFF [WP-FE-007] | DEF-BI-004 | COV-BI-004A/B.
   * ENTITY_TYPES offers outpoint and descriptor, but the pinned backend matcher
   * only matches txid/address hashes. Accepted registration is not a functioning
   * alert. Backend WP-BI-004 owns registration/matcher/store repair; see its
   * source annotations and frontend-findings.json for cross-repository evidence.
   * 1. Agree a versioned expanded-entity DTO with WP-BI-004 before changing
   *    IntelligenceApiService.addWatchlistEntity$. Normalize outpoint as strict
   *    lowercase 64-hex txid plus uint32 vout under the selected backend network.
   * 2. Expand public descriptors in the browser over a finite explicit range;
   *    reject private material, require the supported network, and derive public
   *    scriptPubKey children using exactly the backend's matching normalization.
   *    Preserve parent/range metadata and registration progress in the UI.
   * 3. Display registered/indexing/active/failed coverage from actual backend
   *    readback. Do not hide the offered kinds or claim that an opaque parent
   *    hash already covers outputs. Legacy opaque hashes require explicit public
   *    input resubmission because the backend cannot reverse them.
   * 4. Extend watchlists component/service tests for create/read/reload/delete,
   *    finite range validation, wrong-network/private input rejection and failure
   *    recovery. Run npm test -- --maxWorkers=2 src/app/universe/intelligence-platform.
   *    Signet acceptance: watch a real known outpoint's confirmation/spend and a
   *    derived public descriptor output; verify persisted matching notification,
   *    owner isolation, duplicate suppression and retry after service restart.
   * Dependencies: WP-BI-004 and WP-FE-008/WP-BI-001 credential context. Rollback
   *    preserves parent/child registration metadata; never discard stored watches.
   */
  addEntity(watchlistId: string): void {
    const raw = (this.entityRaw[watchlistId] || '').trim();
    if (!raw) { return; }
    if (this.refusal(raw)) { return; }
    const type = this.entityType[watchlistId] || 'address';
    let scripts;
    try {
      if (type === 'descriptor') scripts = descriptorScripts(raw, this.state?.network || this.state?.env?.ROOT_NETWORK || 'mainnet', this.descriptorStart[watchlistId] ?? 0, this.descriptorCount[watchlistId] ?? 20);
      if (type === 'outpoint' && (!/^[a-f0-9]{64}:(?:0|[1-9][0-9]*)$/i.test(raw) || !Number.isSafeInteger(Number(raw.slice(65))) || Number(raw.slice(65)) > 0xffffffff)) throw Error('Supply an outpoint as transaction ID:output index');
    } catch (error) {
      this.loadError = error instanceof Error ? error.message : 'Invalid watch input';
      if (type === 'descriptor') this.entityRaw[watchlistId] = '';
      return;
    }
    this.run(this.api.addWatchlistEntity$(watchlistId, type, raw, (this.entityLabel[watchlistId] || '').trim() || 'Monitored Item', scripts), () => {
      this.entityRaw[watchlistId] = '';
      this.entityLabel[watchlistId] = '';
      this.load();
    });
  }

  addRule(watchlistId: string): void {
    const threshold = this.ruleThreshold[watchlistId];
    const channel = this.ruleChannel[watchlistId] || 'in_app';
    this.run(this.api.addWatchlistRule$(watchlistId, this.ruleCondition[watchlistId] || 'confirmation', channel, threshold === null || threshold === undefined ? undefined : Number(threshold), channel === 'webhook' ? (this.ruleWebhook[watchlistId] || '').trim() : undefined), () => this.load());
  }

  acknowledge(notificationId: string): void {
    this.run(this.api.acknowledgeNotification$(notificationId), () => this.loadNotifications());
  }

  ngOnDestroy(): void {
    this.destroyed=true;this.context.unsubscribe();this.reset();
  }
}
