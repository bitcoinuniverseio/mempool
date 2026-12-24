import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { SharedModule } from '@app/shared/shared.module';
import { ClockchainComponent } from '@components/clockchain/clockchain.component';

@NgModule({
  declarations: [
    ClockchainComponent,
  ],
  imports: [
    CommonModule,
    SharedModule,
  ],
  exports: [
    ClockchainComponent,
  ],
})
export class ClockchainModule { }
