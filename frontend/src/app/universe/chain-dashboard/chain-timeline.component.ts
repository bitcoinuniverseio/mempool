import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  Input,
} from '@angular/core';
import { RouterModule } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { StateService } from '@app/services/state.service';
import { ThemeService } from '@app/services/theme.service';
import {
  CandidateCubeReading,
  cubeGradient,
} from '@app/universe/multichain-explorer/candidate-buckets';
import {
  ChainTimelineReading,
  TimelineConfirmedCube,
  TimelineFutureSlot,
} from '@app/universe/chain-dashboard/chain-timeline';
import { ExplorerChain } from '@app/universe/universe.types';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

/**
 * The horizontal block strip: upcoming target slots on one side of the
 * divider, recent confirmed blocks on the other, one cube per block or
 * slot, its height above it. The time-direction toggle flips the whole
 * strip, reusing the same preference stream the Bitcoin strip honors so
 * the direction cannot differ between chains.
 */
@Component({
  selector: 'app-chain-timeline',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule],
  templateUrl: './chain-timeline.component.html',
  styleUrls: ['./chain-timeline.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChainTimelineComponent {
  @Input() chain: Exclude<ExplorerChain, 'bitcoin'>;
  @Input() reading: ChainTimelineReading | null = null;
  @Input() loading = false;
  /** The ticker the confirmed cubes' fee totals are stated in. */
  @Input() ticker = '';

  readonly timeLtr$: BehaviorSubject<boolean>;
  dragging = false;
  private dragPointerId: number | null = null;
  private dragStartX = 0;
  private dragStartScroll = 0;
  private dragged = false;

  constructor(
    private readonly stateService: StateService,
    private readonly theme: ThemeService
  ) {
    this.timeLtr$ = this.stateService.timeLtr;
  }

  toggleDirection(): void {
    this.stateService.timeLtr.next(!this.stateService.timeLtr.value);
  }

  formatCompactFee(raw: string | null | undefined): string {
    if (!raw) {
      return '';
    }
    const trimmed = raw.trim();
    if (!/^\d+(?:\.\d+)?$/.test(trimmed)) {
      return trimmed;
    }
    const num = Number(trimmed);
    if (!Number.isFinite(num)) {
      return trimmed;
    }
    if (num >= 1000) {
      return Math.round(num).toLocaleString('en-US');
    }
    if (num >= 1) {
      return num.toFixed(2).replace(/\.?0+$/, '');
    }
    return num.toPrecision(3).replace(/\.?0+$/, '');
  }

  startDrag(event: PointerEvent): void {
    if (event.pointerType !== 'mouse' || event.button !== 0) {
      return;
    }
    const scroller = event.currentTarget as HTMLElement;
    this.dragPointerId = event.pointerId;
    this.dragStartX = event.clientX;
    this.dragStartScroll = scroller.scrollLeft;
    this.dragged = false;
    scroller.setPointerCapture(event.pointerId);
  }

  drag(event: PointerEvent): void {
    if (event.pointerId !== this.dragPointerId) {
      return;
    }
    const distance = event.clientX - this.dragStartX;
    if (!this.dragging && Math.abs(distance) < 4) {
      return;
    }
    this.dragging = true;
    this.dragged = true;
    (event.currentTarget as HTMLElement).scrollLeft = this.dragStartScroll - distance;
    event.preventDefault();
  }

  endDrag(event: PointerEvent): void {
    if (event.pointerId !== this.dragPointerId) {
      return;
    }
    const scroller = event.currentTarget as HTMLElement;
    if (scroller.hasPointerCapture(event.pointerId)) {
      scroller.releasePointerCapture(event.pointerId);
    }
    this.dragPointerId = null;
    this.dragging = false;
    setTimeout(() => this.dragged = false);
  }

  suppressDragClick(event: MouseEvent): void {
    if (!this.dragged) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  }

  /**
   * Future slots in visual order for the default right-to-left time flow:
   * the furthest slot at the outer edge, the next slot beside the divider.
   */
  get futureDisplay(): readonly TimelineFutureSlot[] {
    return this.reading ? [...this.reading.future].reverse() : [];
  }

  cubeBackground(cube: CandidateCubeReading): string {
    return cubeGradient(cube, this.theme.mempoolFeeColors);
  }

  confirmedBackground(cube: TimelineConfirmedCube): string {
    const fill = cube.fillPercent;
    return `linear-gradient(to top, var(--u-block-confirmed-from) 0%, var(--u-block-confirmed-from) ${fill}%, var(--u-block-confirmed-empty) ${fill}%, var(--u-block-confirmed-to) 100%)`;
  }

  trackBySlot(_index: number, slot: TimelineFutureSlot): string {
    return slot.height?.exact ?? String(_index);
  }

  trackByBlock(_index: number, cube: TimelineConfirmedCube): string {
    return cube.hash;
  }
}
