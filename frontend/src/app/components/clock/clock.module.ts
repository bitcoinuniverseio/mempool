import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { SharedModule } from '@app/shared/shared.module';
import { ClockComponent } from '@components/clock/clock.component';
import { ClockFaceComponent } from '@components/clock-face/clock-face.component';
import { ClockchainModule } from '@components/clockchain/clockchain.module';

@NgModule({
  declarations: [
    ClockComponent,
    ClockFaceComponent,
  ],
  imports: [
    CommonModule,
    SharedModule,
    ClockchainModule,
    RouterModule.forChild([{ path: '', component: ClockComponent }]),
  ],
})
export class ClockModule { }
