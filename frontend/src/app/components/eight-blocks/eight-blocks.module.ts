import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { SharedModule } from '@app/shared/shared.module';
import { EightBlocksComponent } from '@components/eight-blocks/eight-blocks.component';

@NgModule({
  declarations: [
    EightBlocksComponent,
  ],
  imports: [
    CommonModule,
    SharedModule,
    RouterModule.forChild([{ path: '', component: EightBlocksComponent }]),
  ],
})
export class EightBlocksModule { }
