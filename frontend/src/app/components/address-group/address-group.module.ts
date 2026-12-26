import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { SharedModule } from '@app/shared/shared.module';
import { AddressGroupComponent } from '@components/address-group/address-group.component';

@NgModule({
  declarations: [
    AddressGroupComponent,
  ],
  imports: [
    CommonModule,
    SharedModule,
    RouterModule.forChild([{ path: '', component: AddressGroupComponent }]),
  ],
})
export class AddressGroupModule { }
