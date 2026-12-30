import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { AssetDestination } from './asset-destination';

/** The name of an asset. It opens the asset wherever {@link AssetDestination} says it can be seen. */
@Component({
  selector: 'app-universe-asset-name',
  standalone: true,
  imports: [CommonModule, RouterModule, RelativeUrlPipe],
  templateUrl: './asset-name.component.html',
  styleUrls: ['./asset-name.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AssetNameComponent {
  @Input() label = '';
  @Input() to: AssetDestination | null = null;

  get route(): readonly [string, string] | null {
    return this.to?.kind === 'page' ? this.to.route : null;
  }

  get market(): string | null {
    return this.to?.kind === 'market' ? this.to.url : null;
  }
}
