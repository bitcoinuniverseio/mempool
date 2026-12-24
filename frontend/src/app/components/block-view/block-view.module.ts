import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { SharedModule } from '@app/shared/shared.module';
import { BlockViewComponent } from '@components/block-view/block-view.component';

@NgModule({
  declarations: [
    BlockViewComponent,
  ],
  imports: [
    CommonModule,
    SharedModule,
    RouterModule.forChild([{ path: '', component: BlockViewComponent }]),
  ],
})
export class BlockViewModule { }
