import { TransactionsListModule } from '@components/transactions-list/transactions-list.module';
import { TrailComponent } from '@app/universe/trail/trail.component';
import { NgModule, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Routes, RouterModule } from '@angular/router';
import { TransactionComponent } from '@components/transaction/transaction.component';
import { TransactionDetailsComponent } from '@components/transaction/transaction-details/transaction-details.component';
import { SharedModule } from '@app/shared/shared.module';
import { TxBowtieModule } from '@components/tx-bowtie-graph/tx-bowtie.module';
import { TransactionExtrasModule } from '@components/transaction/transaction-extras.module';
import { GraphsModule } from '@app/graphs/graphs.module';
import { TxArtComponent } from '@app/universe/art/tx-art.component';
import { UniverseSharedModule } from '@app/universe/universe-shared.module';
import { AssetInventoryComponent } from '@app/universe/asset-inventory/asset-inventory.component';
import { BookmarkButtonComponent } from '@app/universe/bookmark-button/bookmark-button.component';
import { BitmapPlaceComponent } from '@app/universe/bitmap-place/bitmap-place.component';
import { TxExplainerComponent } from '@app/universe/tx-explainer/tx-explainer.component';
import { SaleReceiptComponent } from '@app/universe/sale-receipt/sale-receipt.component';
import { SendOutcomeComponent } from '@app/shared/components/send-outcome/send-outcome.component';
import { TransactionRawComponent } from '@components/transaction/transaction-raw.component';
import { CpfpInfoComponent } from '@components/transaction/cpfp-info.component';
import { StateService } from '@app/services/state.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

const routes: Routes = [
  {
    path: '',
    // A bare /tx goes home on the selected network, not to the root network.
    redirectTo: () => new RelativeUrlPipe(inject(StateService)).transform('/'),
    pathMatch: 'full',
  },
  {
    path: 'preview',
    component: TransactionRawComponent,
  },
  {
    path: ':id',
    component: TransactionComponent,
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
export class TransactionRoutingModule { }

@NgModule({
  imports: [
    CommonModule,
    TransactionRoutingModule,
    SharedModule,
    TransactionsListModule,
    GraphsModule,
    UniverseSharedModule,
    SendOutcomeComponent,
    AssetInventoryComponent,
    BookmarkButtonComponent,
    BitmapPlaceComponent,
    TxExplainerComponent,
    SaleReceiptComponent,
    TxArtComponent,
    TrailComponent,
    TxBowtieModule,
    TransactionExtrasModule,
  ],
  declarations: [
    TransactionComponent,
    TransactionDetailsComponent,
    TransactionRawComponent,
    CpfpInfoComponent,
  ],
  exports: [
    TransactionComponent,
    TransactionDetailsComponent,
    CpfpInfoComponent,
  ]
})
export class TransactionModule { }






