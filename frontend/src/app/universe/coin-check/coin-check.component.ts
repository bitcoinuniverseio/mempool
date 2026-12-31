import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Input, OnChanges, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { Utxo } from '@interfaces/electrs.interface';
import { UniverseApiService } from '@app/universe/universe-api.service';
import { HubArtComponent } from '@app/universe/hub/hub-art.component';
import { inscriptionArt } from '@app/universe/hub/universe-hub.service';
import { protocolLogo } from '@app/universe/protocol-badge/protocol-badge.component';
import { protocolName } from '@app/universe/asset-inventory/asset-inventory.view';
import { initialsFor, presentQuantity, shortenAssetId } from '@app/universe/asset-summary/asset-summary.presentation';
import { SharedModule } from '@app/shared/shared.module';
import {
  CheckedCoin, CoinAsset, CoinCheck, CoinKnowledge, NOTHING_KNOWN, checkCoins$, coinList, coinsWith,
} from './coin-check';

const FIRST_ROWS = 6;

/** One name for the kinds that share an index, so a list does not name it four times. */
const FAMILY: Readonly<Record<string, string>> = { atomicals_nft: 'Atomicals', arc20: 'Atomicals', realms: 'Atomicals', subrealms: 'Atomicals' };

function familyName(protocolId: string): string {
  return FAMILY[protocolId] ?? protocolName(protocolId);
}

interface KeepRow {
  readonly coin: CheckedCoin;
  readonly name: string;
  readonly art: string | null;
  readonly initials: string;
  readonly logo: ReturnType<typeof protocolLogo>;
  readonly protocol: string;
  readonly amount: string | null;
  readonly more: number;
}

interface CoinCheckView {
  readonly check: CoinCheck;
  readonly keep: readonly KeepRow[];
  readonly empty: number;
  readonly emptySats: number;
  readonly open: number;
  /** Coins that wait for a block, which no index can answer for yet. */
  readonly waiting: number;
  readonly protocols: string;
}

/** Sorts the coins of an address into the ones to keep and the ones with nothing on them. Starts only when asked. */
@Component({
  selector: 'app-universe-coin-check',
  standalone: true,
  imports: [CommonModule, RouterModule, SharedModule, HubArtComponent],
  templateUrl: './coin-check.component.html',
  styleUrls: ['./coin-check.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CoinCheckComponent implements OnChanges, OnDestroy {
  @Input() utxos: Utxo[] | null = null;

  view: CoinCheckView | null = null;
  showAll = false;
  copied: 'copied' | 'failed' | null = null;
  readonly firstRows = FIRST_ROWS;

  private known: CoinKnowledge = NOTHING_KNOWN;
  private reading: Subscription | null = null;

  constructor(private api: UniverseApiService, private changes: ChangeDetectorRef) {}

  /** A coin that arrives or leaves changes the list. What is known about the others stays true. */
  ngOnChanges(): void {
    if (this.view) { this.start(); }
  }

  ngOnDestroy(): void {
    this.reading?.unsubscribe();
  }

  start(): void {
    this.reading?.unsubscribe();
    this.copied = null;
    this.reading = checkCoins$(this.api, this.utxos ?? [], this.known).subscribe(({ known, check }) => {
      this.known = known;
      this.view = present(check);
      this.changes.markForCheck();
    });
  }

  rows(view: CoinCheckView): readonly KeepRow[] {
    return this.showAll ? view.keep : view.keep.slice(0, FIRST_ROWS);
  }

  copyKeep(view: CoinCheckView): void {
    const done = (result: 'copied' | 'failed'): void => { this.copied = result; this.changes.markForCheck(); };
    const clipboard = typeof navigator === 'undefined' ? undefined : navigator.clipboard;
    if (typeof clipboard?.writeText !== 'function') { done('failed'); return; }
    clipboard.writeText(coinList(view.keep.map(row => row.coin))).then(() => done('copied'), () => done('failed'));
  }

  trackCoin(_index: number, row: KeepRow): string { return row.coin.outpoint; }
}

const INSCRIPTION = /^[0-9a-f]{64}i\d+$/;
/** An id nobody can read, in place of a name. */
const LONG_ID = /^[0-9a-f]{40,}(i\d+)?$/;

/** Art first, then tokens, then a rare sat: the name a person knows the coin by. */
function lead(assets: readonly CoinAsset[]): CoinAsset {
  return assets.find(asset => INSCRIPTION.test(asset.assetId)) ?? assets.find(asset => asset.protocolId !== 'rare_sats') ?? assets[0];
}

function keepRow(coin: CheckedCoin): KeepRow {
  const asset = lead(coin.assets);
  const isArt = INSCRIPTION.test(asset.assetId);
  const held = !isArt && asset.quantityAtomic !== null ? presentQuantity(asset.quantityAtomic, asset.decimals, true) : null;
  const name = LONG_ID.test(asset.name) ? shortenAssetId(asset.name, 5) : asset.name;
  return {
    coin,
    name,
    art: isArt ? inscriptionArt(asset.assetId) : null,
    initials: initialsFor('', name, asset.protocolId),
    logo: protocolLogo(asset.protocolId),
    protocol: familyName(asset.protocolId),
    amount: held && held.kind === 'exact' ? held.headline : null,
    more: coin.assets.length - 1,
  };
}

export function present(check: CoinCheck): CoinCheckView {
  const empty = coinsWith(check, 'nothing-found');
  const open = coinsWith(check, 'open');
  return {
    check,
    keep: coinsWith(check, 'keep').map(keepRow),
    empty: empty.length,
    emptySats: empty.reduce((sum, coin) => sum + coin.value, 0),
    open: open.length,
    waiting: open.filter(coin => coin.height === null).length,
    protocols: [...new Set(check.protocolIds.map(familyName))].join(', '),
  };
}
