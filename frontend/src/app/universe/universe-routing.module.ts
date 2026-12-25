import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { ProtocolsHomeComponent } from '@app/universe/absp/protocols-home.component';
import { ProtocolDetailComponent } from '@app/universe/protocol-detail/protocol-detail.component';

const routes: Routes = [
  {
    path: '',
    component: ProtocolsHomeComponent,
  },
  // ABSP tokens live on BNB Smart Chain and have their own pages.
  { path: 'dbtc', redirectTo: 'absp/dbtc', pathMatch: 'full' },
  { path: 'absp', loadComponent: () => import('@app/universe/absp/absp-list.component').then(m => m.AbspListComponent) },
  { path: 'absp/tx/:hash', loadComponent: () => import('@app/universe/absp/absp-receipt.component').then(m => m.AbspReceiptComponent) },
  { path: 'absp/:reference', loadComponent: () => import('@app/universe/absp/absp-token.component').then(m => m.AbspTokenComponent) },
  {
    path: ':id',
    component: ProtocolDetailComponent,
  },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class UniverseRoutingModule { }
