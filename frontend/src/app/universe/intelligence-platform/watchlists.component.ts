import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef, Inject, Optional } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription, Observable, switchMap, tap } from 'rxjs';
import { StateService } from '@app/services/state.service';
import { IntelligenceApiService } from './intelligence-api.service';
import { OwnerKeyService } from './owner-key.service';
import { descriptorScripts } from './watchlist-descriptor';
import { WatchlistLiveService } from './watchlist-live.service';
import { looksSecretLike } from '@app/universe/command-center/command-candidates';
import { UniverseEntry, UniverseLocalService } from '@app/universe/universe-local.service';
import { addressToScriptPubKey, scriptPubKeyToAddress } from '@app/shared/transaction-codec.utils';

export const ENTITY_TYPES = ['address', 'txid', 'outpoint', 'descriptor'] as const;
export const CONDITION_TYPES = ['confirmation', 'value_transfer', 'rbf_replacement', 'feerate_cross', 'reorg_displaced'] as const;

const KIND_NAMES: Record<string, string> = {
  address: $localize`:@@mempool.watch.kind-address:Address`, txid: $localize`:@@mempool.watch.kind-payment:Payment`,
  outpoint: $localize`:@@mempool.watch.kind-coin:One coin of a payment`, descriptor: $localize`:@@mempool.watch.kind-wallet:Whole wallet`,
};
const CONDITIONS: Record<string, { name: string; icon: string }> = {
  confirmation: { name: $localize`:@@mempool.watch.confirmed:It is confirmed`, icon: 'M4 12.500l5 5L20 6.500' },
  value_transfer: { name: $localize`:@@mempool.watch.moves:Money moves`, icon: 'M4 8h14M14 4l4 4-4 4M20 16H6M10 12l-4 4 4 4' },
  rbf_replacement: { name: $localize`:@@mempool.watch.replaced:It is replaced`, icon: 'M5 9a7.500 7.500 0 0 1 13.500-1.500M19 4v4h-4M19 15a7.500 7.500 0 0 1-13.500 1.500M5 20v-4h4' },
  feerate_cross: { name: $localize`:@@mempool.watch.fees:Fees pass a level`, icon: 'M4 18a8.500 8.500 0 1 1 16 0M12 17l4-6' },
  reorg_displaced: { name: $localize`:@@mempool.watch.undone:It is undone`, icon: 'M9 5 4 10l5 5M4 10h10a5.500 5.500 0 0 1 0 11h-3' },
};

/** What the pasted text is. A person can still choose another kind. */
export function detectKind(text: string): typeof ENTITY_TYPES[number] {
  const value = text.trim();
  if (/^[0-9a-f]{64}:\d+$/i.test(value)) { return 'outpoint'; }
  if (/^[0-9a-f]{64}$/i.test(value)) { return 'txid'; }
  if (/^[a-z_]+\(/i.test(value)) { return 'descriptor'; }
  return 'address';
}

/** Capital letters are the same Bitcoin address, but the server compares the text itself. */
export function tidyWatch(text: string): string {
  const value = text.trim();
  return /^(bc|tb|bcrt)1[0-9a-z]+$/i.test(value) ? value.toLowerCase() : value;
}

/** Writes the address again from the script it stands for. One wrong character gives another address. */
export function isRealAddress(address: string, network: string): boolean {
  try {
    const { scriptPubKey } = addressToScriptPubKey(address, network);
    return !!scriptPubKey && scriptPubKeyToAddress(scriptPubKey, network).address === address;
  } catch { return false; }
}

/**
 * Watchlists for the owner whose key this browser holds. Everything shown
 * comes from the backend: the earlier revision offered a "sample watchlist"
 * that existed only in this component's state.
 */
@Component({
  selector: 'app-watchlists',
  standalone: true,
  imports: [CommonModule, FormsModule],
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
  liveStatus = $localize`:@@mempool.watch.live-off:Live alerts off`;
  ruleCondition: Record<string, string> = {};
  ruleThreshold: Record<string, number | null> = {};
  ruleChannel: Record<string, string> = {};
  ruleWebhook: Record<string, string> = {};

  private requests=new Map<string,Subscription>();private context=new Subscription();private revision=0;private destroyed=false;
  webhookError:string|null=null;notificationError:string|null=null;loadingNotifications=false;
  private reset():void {this.starting?.unsubscribe();this.startRaw='';this.startError=null;this.pastedKey='';this.keyCopied=false;this.confirming=null;this.descriptorStart={};this.descriptorCount={};this.liveStatus=$localize`:@@mempool.watch.live-off:Live alerts off`;this.revision++;for(const s of this.requests.values())s.unsubscribe();this.requests.clear();this.watchlists=[];this.webhooks=[];this.notifications=[];this.entityType={};this.entityRaw={};this.entityLabel={};this.ruleCondition={};this.ruleThreshold={};this.ruleChannel={};this.ruleWebhook={};this.newName='';this.loading=false;this.loadingNotifications=false;this.busy=false;this.loadError=null;this.webhookError=null;this.notificationError=null;}
  private track(slot:string,source:Observable<any>,observer:any):void {
    if(this.destroyed||!this.hasKey)return;this.requests.get(slot)?.unsubscribe();const revision=this.revision,key=this.ownerKey.key,network=this.state?.network;
    const current=()=>!this.destroyed&&revision===this.revision&&key===this.ownerKey.key&&network===this.state?.network;
    const sub=source.subscribe({next:v=>{if(current())observer.next?.(v);},error:e=>{if(current())observer.error?.(e);}});
    if(!sub.closed){this.requests.set(slot,sub);sub.add(()=>{if(this.requests.get(slot)===sub)this.requests.delete(slot);});}
  }
  private reload():void {if(this.hasKey&&!this.destroyed){this.load();this.loadWebhooks();this.loadNotifications();}}

  constructor(
    @Inject(IntelligenceApiService) private api: IntelligenceApiService,
    @Inject(OwnerKeyService) private ownerKey: OwnerKeyService,
    @Inject(ChangeDetectorRef) private cdr: ChangeDetectorRef,
    @Optional() @Inject(StateService) private state:StateService=null,
    @Optional() @Inject(WatchlistLiveService) private live: WatchlistLiveService = null,
    @Optional() @Inject(UniverseLocalService) private local: UniverseLocalService = null
  ) {}

  get hasKey(): boolean {
    return this.ownerKey.key !== null;
  }

  ngOnInit(): void {
    this.context.add(this.local?.bookmarks$.subscribe(entries => this.offer(entries)));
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

  readonly say = {
    noBlock: $localize`:@@mempool.watch.no-block:Not in a block yet`, block: $localize`:@@mempool.watch.block:Block`,
    from: $localize`:@@mempool.watch.from:From`, on: $localize`:@@mempool.watch.on:On`, off: $localize`:@@mempool.watch.off:Off`,
    fee: $localize`:@@mempool.watch.fee:Fee, in sat/vB`, smallest: $localize`:@@mempool.watch.smallest:Smallest amount, in sats (optional)`,
    read: $localize`:@@mempool.watch.read:Mark read`, stop: $localize`:@@mempool.watch.stop:Stop watching`,
    removeAlert: $localize`:@@mempool.watch.remove-alert:Remove alert`, remove: $localize`:@@mempool.watch.delete:Delete`,
  };

  /** The first item. One press makes the account, the list and the alert behind it. */
  startRaw = '';
  startError: string | null = null;
  pastedKey = '';
  keyCopied = false;
  private starting?: Subscription;

  /** Nothing is watched yet, so the page asks for the first thing and for nothing else. */
  get isStart(): boolean { return !this.hasKey || (!this.watchlists.length && !this.loadError && (!this.loading || (this.busy && !!this.startRaw))); }

  /** Addresses this person already saved here. They need no typing. */
  saved: { value: string; label: string }[] = [];
  private offer(entries: readonly UniverseEntry[]): void {
    const network = this.state?.network || 'mainnet';
    this.saved = entries.filter(entry => entry.chain === 'bitcoin' && entry.network === network && entry.kind === 'address')
      .slice(0, 3).map(({ value, label }) => ({ value, label: label && label !== value ? label : value.slice(0, 8) + '…' + value.slice(-6) }));
    this.cdr.markForCheck();
  }

  /** Why this cannot be watched, or null. A wrong address would be watched for ever and never move. */
  private unusable(value: string, type: string): string | null {
    const network = this.state?.network || this.state?.env?.ROOT_NETWORK || 'mainnet';
    if (type === 'address' && !isRealAddress(value, network === 'mainnet' ? '' : network)) {
      return $localize`:@@mempool.watch.not-address:This is not a Bitcoin address or payment. Check it and paste it again.`;
    }
    return null;
  }

  start(): void {
    const raw = tidyWatch(this.startRaw);
    if (this.destroyed || this.busy || !raw || this.refusal(raw)) { return; }
    const type = detectKind(raw);
    let scripts;
    this.startError = this.unusable(raw, type);
    if (this.startError) { return; }
    try {
      if (type === 'descriptor') { scripts = descriptorScripts(raw, this.state?.network || this.state?.env?.ROOT_NETWORK || 'mainnet', 0, 20); }
    } catch (error) {
      this.startError = error instanceof Error ? error.message : 'Invalid watch input';
      return;
    }
    const label = this.saved.find(entry => entry.value === raw)?.label || this.kindName(type);
    const fail = (err: any) => { this.busy = false; this.startError = this.failure(err, ''); this.cdr.markForCheck(); };
    const watch = () => {
      this.busy = true;
      let made = '', added = false;
      this.track('start', this.api.createWatchlist$($localize`:@@mempool.watch.my-list:My list`).pipe(
        switchMap(list => {
          made = list?.watchlist_id ?? '';
          if (!made) { throw new Error('no list'); }
          return this.api.addWatchlistEntity$(made, type, raw, label, scripts);
        }),
        // Money moves for an address. A payment has no more money to move, so it is watched until it is in a block.
        tap(() => { added = true; }),
        switchMap(() => this.api.addWatchlistRule$(made, type === 'txid' ? 'confirmation' : 'value_transfer', 'in_app')),
      ), {
        next: () => { this.busy = false; this.startRaw = ''; this.load(); },
        error: (err: any) => {
          fail(err);
          if (!made) { return; }
          // Saved without its alert: the list says so itself and offers to turn it on.
          if (added) { this.startError = null; }
          // The list exists. What was pasted waits in its own field, so nothing is typed twice.
          this.startRaw = ''; this.load();
          if (!added) { this.entityRaw[made] = raw; this.entityType[made] = type; }
        },
      });
    };
    if (this.hasKey) { watch(); return; }
    this.busy = true;
    this.starting = this.api.createOwner$('Watch lists').subscribe({
      next: (res) => {
        if (this.destroyed) { return; }
        this.busy = false;
        if (typeof res?.secret_key !== 'string' || typeof res.network !== 'string' || !this.ownerKey.set(res.secret_key, res.network)) { fail(null); return; }
        this.startRaw = raw;
        watch();
      },
      error: fail,
    });
  }

  /** Lists made on another device open here with their key. */
  useKey(): void {
    const key = this.pastedKey.trim();
    this.pastedKey = '';
    if (!this.ownerKey.set(key)) { this.startError = $localize`:@@mempool.watch.bad-key:This is not a watch list key.`; }
  }

  async copyKey(): Promise<void> {
    try { await navigator.clipboard.writeText(this.ownerKey.key ?? ''); this.keyCopied = true; } catch { this.keyCopied = false; }
    this.cdr.markForCheck();
  }

  /** The list about to be deleted; its hashed addresses cannot be read back. */
  confirming: string | null = null;

  detect(watchlistId: string, text: string): void { this.entityType[watchlistId] = detectKind(text || ''); }

  /** Another alert starts without the amount typed for the last one. */
  pick(watchlistId: string): void { this.ruleThreshold[watchlistId] = null; }

  /** Why this text is not sent, or null. */
  refusal(text: string | undefined): string | null {
    const value = (text || '').trim();
    if (looksSecretLike(value)) { return $localize`:@@mempool.watch.secret:This looks like a private key or seed phrase. It was not sent.`; }
    if (/^[a-z]pub[1-9A-HJ-NP-Za-km-z]{50,}$/.test(value)) { return $localize`:@@mempool.watch.descriptor:To watch a wallet, paste its full descriptor.`; }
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
    if (err?.status === 401) { return $localize`:@@mempool.watch.key-refused:Your key was not accepted.`; }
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
    this.startError = null;
    const raw = tidyWatch(this.entityRaw[watchlistId] || '');
    if (!raw) { return; }
    if (this.refusal(raw)) { return; }
    const type = this.entityType[watchlistId] || 'address';
    const wrong = this.unusable(raw, type);
    if (wrong) { this.loadError = wrong; return; }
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

  /** The usual alert for what is on this list: money for an address, a block for a payment. */
  alertOn(list: { watchlist_id: string; entities: { entity_type: string }[] }): void {
    const payments = list.entities.every(item => item.entity_type === 'txid');
    this.run(this.api.addWatchlistRule$(list.watchlist_id, payments ? 'confirmation' : 'value_transfer', 'in_app'), () => this.load());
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
