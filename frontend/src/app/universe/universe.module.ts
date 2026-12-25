import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { SharedModule } from '@app/shared/shared.module';
import { UniverseRoutingModule } from '@app/universe/universe-routing.module';
import { UniverseSharedModule } from '@app/universe/universe-shared.module';
import { ProtocolDirectoryComponent } from '@app/universe/protocol-directory/protocol-directory.component';
import { ProtocolsHomeComponent } from '@app/universe/absp/protocols-home.component';
import { ProtocolDetailComponent } from '@app/universe/protocol-detail/protocol-detail.component';
import { ProtocolShowcaseComponent } from '@app/universe/hub/protocol-showcase.component';

@NgModule({
  declarations: [
    ProtocolsHomeComponent,
    ProtocolDirectoryComponent,
    ProtocolDetailComponent,
  ],
  imports: [
    CommonModule,
    SharedModule,
    UniverseRoutingModule,
    UniverseSharedModule,
    ProtocolShowcaseComponent,
  ],
  exports: [
    UniverseSharedModule,
  ],
})
export class UniverseModule { }
