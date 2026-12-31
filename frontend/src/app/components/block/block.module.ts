import { TransactionsListModule } from '@components/transactions-list/transactions-list.module';
import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { inject } from '@angular/core';
import { Routes, RouterModule, Router } from '@angular/router';
import { BlockComponent } from '@components/block/block.component';
import { BlockTransactionsComponent } from '@components/block/block-transactions.component';
import { BlockToComeComponent } from '@components/block/block-to-come.component';
import { BlockTxSummaryComponent } from '@components/block/block-tx-summary.component';
import { SharedModule } from '@app/shared/shared.module';
import { BlockAssetsComponent } from '@app/universe/block-assets/block-assets.component';
import { AssetInventoryComponent } from '@app/universe/asset-inventory/asset-inventory.component';
import { ArtWallComponent } from '@app/universe/art/art-wall.component';
import { BookmarkButtonComponent } from '@app/universe/bookmark-button/bookmark-button.component';
import { BitmapPlaceComponent } from '@app/universe/bitmap-place/bitmap-place.component';

const routes: Routes = [
  {
    // A bare /block has no block to show: send people to the block list.
    path: '',
    pathMatch: 'full',
    redirectTo: () => {
      const url = inject(Router).getCurrentNavigation()?.extractedUrl?.toString() || '/block';
      return url.split('?')[0].replace(/\/block\/?$/, '/blocks');
    },
  },
  {
    path: ':id',
    component: BlockComponent,
    data: {
      ogImage: true
    }
  }
];

@NgModule({
  imports: [
    RouterModule.forChild(routes)
  ],
  exports: [
    RouterModule
  ]
})
export class BlockRoutingModule { }

@NgModule({
  imports: [
    CommonModule,
    BlockRoutingModule,
    SharedModule,
    TransactionsListModule,
    BlockAssetsComponent,
    AssetInventoryComponent,
    BookmarkButtonComponent,
    BitmapPlaceComponent,
    BlockToComeComponent,
    ArtWallComponent,
  ],
  declarations: [
    BlockComponent,
    BlockTransactionsComponent,
    BlockTxSummaryComponent,
  ]
})
export class BlockModule { }






