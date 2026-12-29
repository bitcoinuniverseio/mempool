import { ChangeDetectionStrategy, Component, Input, OnChanges, SimpleChanges } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Observable, catchError, map, of, startWith } from 'rxjs';
import { groupIntegerDigits, presentQuantity } from '@app/universe/asset-summary/asset-summary.presentation';
import { AssetDestination, assetDestination } from '@app/universe/asset-name/asset-destination';
import { UniverseApiService } from '@app/universe/universe-api.service';
import {
  ExplorerAssetAction,
  ExplorerAssetRef,
  ExplorerNotableSat,
  ExplorerOutpointPosition,
  ExplorerProtocolDefinition,
  ExplorerTransactionAssetFlow,
} from '@app/universe/universe.types';

type FlowStateKind = 'loading' | 'flow' | 'unconfigured' | 'error';

export interface FlowViewState {
  kind: FlowStateKind;
  flow?: ExplorerTransactionAssetFlow;
}

@Component({
  selector: 'app-universe-asset-flow',
  templateUrl: './asset-flow.component.html',
  styleUrls: ['./asset-flow.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false,
})
export class AssetFlowComponent implements OnChanges {
  @Input() txid: string;
  /**
   * The same status revision the summary receives (block hash, confirmation,
   * replacement). A change re-reads the flow so the two panels never disagree
   * about one transaction.
   */
  @Input() statusRevision: string | number | boolean | null = null;

  state$: Observable<FlowViewState>;

  private badgeCache = new Map<string, ExplorerProtocolDefinition>();

  constructor(private universeApiService: UniverseApiService) {}

  /**
   * Re-read on a new txid or a new status revision (confirmation, replacement,
   * reorg). Assigning a new stream lets the async pipe drop the old request, so
   * a late answer for the previous state is never rendered.
   */
  ngOnChanges(changes: SimpleChanges): void {
    if ((!changes.txid && !changes.statusRevision) || !this.txid) {
      return;
    }
    this.state$ = this.universeApiService.getTransactionFlow$(this.txid).pipe(
      map((flow): FlowViewState => ({ kind: 'flow', flow })),
      catchError((error: HttpErrorResponse) => {
        const body = error?.error;
        const code = body && typeof body === 'object' ? body.error : null;
        if (error?.status === 503 || code === 'bitcoin-authority-unconfigured') {
          return of<FlowViewState>({ kind: 'unconfigured' });
        }
        return of<FlowViewState>({ kind: 'error' });
      }),
      startWith<FlowViewState>({ kind: 'loading' }),
    );
  }

  /** Truthful evidence chip for the whole section. */
  evidenceLabel(flow: ExplorerTransactionAssetFlow): string {
    if (flow.status === 'mempool-candidate') {
      return $localize`:@@universe.flow.pending:Waiting for a block`;
    }
    if (!flow.complete) {
      if (flow.unknownAttachmentCount > 0) {
        return $localize`:@@universe.flow.incomplete-count:Coins not checked: ${flow.unknownAttachmentCount}:count:`;
      }
      // Say which side is proven when the only gap is discarded inventory.
      if (this.limitedByCoverage(flow)) {
        return $localize`:@@universe.flow.outputs-proven:What comes out is checked`;
      }
      return $localize`:@@universe.flow.incomplete:Partly checked`;
    }
    return $localize`:@@universe.flow.complete:Checked`;
  }

  evidenceKind(flow: ExplorerTransactionAssetFlow): string {
    if (flow.status === 'mempool-candidate') {
      return 'pending';
    }
    if (!flow.complete) {
      return this.limitedByCoverage(flow) ? 'partial' : 'incomplete';
    }
    return 'complete';
  }

  /** True when the authority answered but keeps no inventory for some outpoint. */
  hasCoverageBoundary(flow: ExplorerTransactionAssetFlow): boolean {
    return (flow.outOfCoverageCount ?? 0) > 0;
  }

  /**
   * True when discarded inventory is the *only* thing left unproven. A real
   * lookup failure alongside it is the more serious fact and must win, so the
   * section never explains an outage as a coverage boundary.
   */
  limitedByCoverage(flow: ExplorerTransactionAssetFlow): boolean {
    return this.hasCoverageBoundary(flow) && flow.unknownAttachmentCount === 0;
  }

  /** Empty state copy: a proven negative reads differently from missing evidence. */
  emptyLabel(flow: ExplorerTransactionAssetFlow): string {
    if (!flow.complete) {
      if (this.limitedByCoverage(flow)) {
        return $localize`:@@universe.flow.empty-outputs-proven:No supported assets on the outputs of this transaction`;
      }
      // The chip above already says the evidence is incomplete. Repeating it
      // here told the reader nothing new; what they need is what that means
      // for this transaction, which is that absence has not been proven.
      return $localize`:@@universe.flow.empty-incomplete:None found. There may be some we could not check.`;
    }
    return $localize`:@@universe.flow.empty-proven:No supported assets detected on this transaction`;
  }

  /** Explains an empty inputs column without asserting more than is proven. */
  inputsNote(flow: ExplorerTransactionAssetFlow): string {
    if (flow.coinbase) {
      return $localize`:@@universe.flow.coinbase:Coinbase transaction: no inputs to spend`;
    }
    if (this.limitedByCoverage(flow)) {
      return $localize`:@@universe.flow.inputs-out-of-coverage:These coins are already spent, so we do not know what they carried`;
    }
    if (flow.complete) {
      return $localize`:@@universe.flow.inputs-clean:No supported assets on the inputs`;
    }
    return $localize`:@@universe.flow.inputs-unproven:We do not know what these coins carried`;
  }

  isEmpty(flow: ExplorerTransactionAssetFlow): boolean {
    return !flow.inputs?.length && !flow.outputs?.length;
  }

  /**
   * Minimal badge descriptor. Protocol display names come from the registry
   * elsewhere; here the id is the truthful label without inventing metadata.
   */
  badgeFor(protocolId: string): ExplorerProtocolDefinition {
    if (!this.badgeCache.has(protocolId)) {
      this.badgeCache.set(protocolId, {
        id: protocolId,
        shortName: protocolId,
        displayName: protocolId,
        visualToken: protocolId,
      } as ExplorerProtocolDefinition);
    }
    return this.badgeCache.get(protocolId);
  }

  /**
   * One or two sentences that a reader with no protocol knowledge can act on.
   *
   * The rule the whole product rests on applies here more than anywhere: this
   * never says "sold", "bought", or "traded", because the authority proves what
   * moved, not why. It describes actions the authority reported and counts
   * positions it proved, and nothing else.
   */
  plainSummary(flow: ExplorerTransactionAssetFlow): string {
    if (flow.coinbase) {
      return $localize`:@@universe.flow.summary-coinbase:This is the coinbase transaction that pays the miner. It has no inputs to spend.`;
    }

    const actionCounts = new Map<string, number>();
    for (const action of flow.actions ?? []) {
      if (!action?.actionType) {continue;}
      actionCounts.set(action.actionType, (actionCounts.get(action.actionType) ?? 0) + 1);
    }

    const outputs = flow.outputs?.length ?? 0;
    const inputs = flow.inputs?.length ?? 0;

    let core: string;
    if (actionCounts.size > 0) {
      const phrases = [...actionCounts.entries()].map(
        ([type, count]) => `${count} ${this.actionLabel({ actionType: type } as ExplorerAssetAction).toLowerCase()}`,
      );
      core = $localize`:@@universe.flow.summary-actions:This transaction has ${phrases.join(', ')}:actions:.`;
    } else if (outputs > 0) {
      core = $localize`:@@universe.flow.summary-positions:This transaction puts assets on ${outputs}:outputs: of its outputs.`;
    } else if (inputs > 0) {
      core = $localize`:@@universe.flow.summary-inputs-only:It spends coins that carried assets. None were found on what comes out.`;
    } else if (flow.complete) {
      core = $localize`:@@universe.flow.summary-none:No supported protocol asset is involved in this transaction.`;
    } else {
      core = $localize`:@@universe.flow.summary-unproven:We do not know yet if assets move here.`;
    }

    if (flow.status === 'mempool-candidate') {
      return core + ' ' + $localize`:@@universe.flow.summary-pending:It is still waiting in the mempool, so this can change if it is replaced.`;
    }
    if (flow.status === 'replaced') {
      return core + ' ' + $localize`:@@universe.flow.summary-replaced:It was replaced by another transaction and will not confirm as it stands.`;
    }
    if (flow.status === 'orphaned') {
      return core + ' ' + $localize`:@@universe.flow.summary-orphaned:The block that contained it is no longer part of the chain.`;
    }
    return core;
  }

  /** Where the named asset itself can be opened. */
  destination(asset: ExplorerAssetRef | undefined, flow: ExplorerTransactionAssetFlow): AssetDestination | null {
    return assetDestination(asset, flow.chain, flow.network);
  }

  /** Route to the dedicated page for the output a position sits on. */
  outpointRoute(position: ExplorerOutpointPosition): string[] | null {
    const outpoint = position?.outpoint;
    if (typeof outpoint !== 'string') {return null;}
    const separator = outpoint.lastIndexOf(':');
    if (separator !== 64) {return null;}
    return ['/outpoint', outpoint.slice(0, 64), outpoint.slice(65)];
  }

  /** Notable sats are the substance of a rare_sats position, not decoration. */
  notableSats(position: ExplorerOutpointPosition): ExplorerNotableSat[] {
    return position.notableSats ?? [];
  }

  rarityLabel(sat: ExplorerNotableSat): string {
    switch (sat.rarity) {
      case 'mythic': return $localize`:@@universe.rarity.mythic:Mythic`;
      case 'legendary': return $localize`:@@universe.rarity.legendary:Legendary`;
      case 'epic': return $localize`:@@universe.rarity.epic:Epic`;
      case 'rare': return $localize`:@@universe.rarity.rare:Rare`;
      case 'uncommon': return $localize`:@@universe.rarity.uncommon:Uncommon`;
      default: return sat.rarity;
    }
  }

  /** Why this sat is notable, stated as the rule that makes it so. */
  rarityReason(sat: ExplorerNotableSat): string {
    switch (sat.rarity) {
      case 'mythic':
        return $localize`:@@universe.rarity.reason-mythic:The first satoshi of the genesis block`;
      case 'legendary':
        return $localize`:@@universe.rarity.reason-legendary:The first satoshi of a cycle, at block ${sat.heightAtomic}:height:`;
      case 'epic':
        return $localize`:@@universe.rarity.reason-epic:The first satoshi of a halving epoch, at block ${sat.heightAtomic}:height:`;
      case 'rare':
        return $localize`:@@universe.rarity.reason-rare:The first satoshi of a difficulty period, at block ${sat.heightAtomic}:height:`;
      case 'uncommon':
        return $localize`:@@universe.rarity.reason-uncommon:The first satoshi of block ${sat.heightAtomic}:height:`;
      default:
        return '';
    }
  }

  trackNotableSat(index: number, sat: ExplorerNotableSat): string {
    return sat.satAtomic;
  }

  assetLabel(asset: ExplorerAssetRef | undefined): string {
    if (!asset) {
      return '';
    }
    if (asset.protocolId === 'rare_sats') {
      return $localize`:@@universe.flow.rare-sats:Rare sats`;
    }
    if (asset.displayName) {
      return asset.displayName;
    }
    if (asset.ticker) {
      return asset.ticker;
    }
    const id = asset.assetId ?? '';
    if (asset.assetKind === 'inscription' && id.length > 20) {
      return id.slice(0, 8) + '…' + id.slice(-3);
    }
    return id.length > 24 ? id.slice(0, 12) + '…' + id.slice(-6) : id;
  }

  shortAddress(address: string | undefined): string {
    if (!address) {
      return '';
    }
    return address.length > 20
      ? address.slice(0, 8) + '…' + address.slice(-6)
      : address;
  }

  /**
   * Group the digits of an exact protocol quantity.
   *
   * These arrive as atomic integers and were printed raw, which at rune or
   * satoshi scale is an unreadable run of digits. Grouping is presentation
   * only: the value is never rounded, scaled, or reinterpreted, because the
   * exact figure is the whole point of showing it.
   */
  groupDigits(value: string | number | null | undefined): string {
    if (value === null || value === undefined) { return ''; }
    const text = String(value);
    if (!/^\d+$/.test(text)) { return text; }
    return text.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  evidenceTitle(position: ExplorerOutpointPosition): string {
    const authority = position.evidence?.authorityId ?? 'unknown';
    const coverage = position.evidence?.coverage ?? 'unknown';
    return $localize`:@@universe.flow.evidence-title:Source ${authority}:authority:, coverage ${coverage}:coverage:`;
  }

  /** Positions whose authority cannot prove absence are visually marked. */
  isPartialEvidence(position: ExplorerOutpointPosition): boolean {
    return position.evidence?.coverage !== 'complete';
  }

  /** Assets present on both sides share an accent so the movement is readable. */
  /**
   * A transfer marks a position only when it names the same asset identity
   * (protocol, ruleset and id) and, when the action lists outpoints, this very
   * output. Another protocol's asset with the same id is never marked.
   */
  isTransferred(position: ExplorerOutpointPosition, flow: ExplorerTransactionAssetFlow): boolean {
    const asset = position.asset;
    if (!asset) {return false;}
    return (flow.actions ?? []).some((action) => {
      if (action.actionType !== 'transfer' || !action.asset) {return false;}
      if (action.asset.protocolId !== asset.protocolId || action.asset.assetId !== asset.assetId
        || (action.asset.ruleset ?? null) !== (asset.ruleset ?? null)) {return false;}
      const outpoints = [...(action.inputOutpoints ?? []), ...(action.outputOutpoints ?? [])];
      return outpoints.length === 0 || outpoints.includes(position.outpoint);
    });
  }

  accentClass(position: ExplorerOutpointPosition, flow: ExplorerTransactionAssetFlow): string {
    return this.isTransferred(position, flow) ? 'transferred' : '';
  }

  actionLabel(action: ExplorerAssetAction): string {
    switch (action.actionType) {
      case 'transfer': return $localize`:@@universe.action.transfer:Transfer`;
      case 'mint': return $localize`:@@universe.action.mint:Mint`;
      case 'etch': return $localize`:@@universe.action.etch:Etch`;
      case 'deploy': return $localize`:@@universe.action.deploy:Deploy`;
      case 'inscribe': return $localize`:@@universe.action.inscribe:Inscribe`;
      case 'burn': return $localize`:@@universe.action.burn:Burn`;
      case 'register': return $localize`:@@universe.action.register:Register`;
      case 'update': return $localize`:@@universe.action.update:Update`;
      default: return action.actionType;
    }
  }

  stateLabel(position: ExplorerOutpointPosition): string {
    switch (position.state) {
      case 'spent': return $localize`:@@universe.state.spent:Spent`;
      case 'pending': return $localize`:@@universe.state.pending:Pending`;
      case 'burned': return $localize`:@@universe.state.burned:Burned`;
      case 'invalidated': return $localize`:@@universe.state.invalidated:Invalidated`;
      case 'unknown': return $localize`:@@universe.state.unknown:Unknown`;
      default: return '';
    }
  }

  trackPosition(index: number, position: ExplorerOutpointPosition): string {
    const asset = position.asset;
    return asset
      ? [position.outpoint, asset.protocolId, asset.ruleset ?? '', asset.assetId].join('|')
      : position.outpoint + '|' + index;
  }

  /**
   * An exact quantity scaled by the divisibility the authority stated, or the
   * exact digits labelled as smallest units when it stated none.
   */
  quantityLabel(quantityAtomic: string | null | undefined, asset: ExplorerAssetRef | undefined): string {
    if (quantityAtomic === null || quantityAtomic === undefined) {return '';}
    const decimals = typeof asset?.decimals === 'number' ? asset.decimals : null;
    const presented = presentQuantity(quantityAtomic, decimals);
    if (presented.kind === 'unknown') {return String(quantityAtomic);}
    if (presented.kind === 'raw') {
      return $localize`:@@universe.flow.smallest-units:${groupIntegerDigits(presented.exact)}:quantity: smallest units`;
    }
    return groupIntegerDigits(presented.exact);
  }

  /** Outputs empty and proven empty are different statements. */
  outputsNote(flow: ExplorerTransactionAssetFlow): string {
    return flow.complete
      ? $localize`:@@universe.flow.outputs-clean:No supported assets on the outputs`
      : $localize`:@@universe.flow.outputs-unproven:None found on what comes out. There may be some we could not check.`;
  }

  trackAction(index: number, action: ExplorerAssetAction): string {
    return action.eventId ?? String(index);
  }
}
