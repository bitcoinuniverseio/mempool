import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { SharedModule } from '@app/shared/shared.module';
import { TransactionsListComponent } from '@components/transactions-list/transactions-list.component';
import { OrdDataComponent } from '@components/ord-data/ord-data.component';
import { AsmComponent } from '@app/shared/components/asm/asm.component';

@NgModule({
  declarations: [
    TransactionsListComponent,
    OrdDataComponent,
    AsmComponent,
  ],
  imports: [
    CommonModule,
    SharedModule,
  ],
  exports: [
    TransactionsListComponent,
  ],
})
export class TransactionsListModule { }
