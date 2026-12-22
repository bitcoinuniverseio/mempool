import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { SharedModule } from '@app/shared/shared.module';
import { MempoolBlockViewComponent } from '@components/mempool-block-view/mempool-block-view.component';

@NgModule({
  declarations: [
    MempoolBlockViewComponent,
  ],
  imports: [
    CommonModule,
    SharedModule,
    RouterModule.forChild([{ path: '', component: MempoolBlockViewComponent }]),
  ],
})
export class MempoolBlockViewModule { }
