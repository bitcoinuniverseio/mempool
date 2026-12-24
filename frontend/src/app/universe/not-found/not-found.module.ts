import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { MasterPageComponent } from '@components/master-page/master-page.component';
import { NotFoundComponent } from '@app/universe/not-found/not-found.component';

/**
 * The page for an address that does not exist, inside the usual header.
 *
 * MasterPageModule is left out on purpose: its own empty path would register
 * first and answer with a blank page.
 */
@NgModule({
  imports: [
    RouterModule.forChild([{
      path: '',
      component: MasterPageComponent,
      children: [{ path: '', component: NotFoundComponent }],
    }]),
  ],
})
export class NotFoundModule {}
