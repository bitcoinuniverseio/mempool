import { Component, ElementRef, OnInit, ViewChild } from '@angular/core';
import { StateService } from '@app/services/state.service';
import { WebsocketService } from '@app/services/websocket.service';
import { Router, ActivatedRoute } from '@angular/router';
import { handleDemoRedirect } from '@app/shared/common.utils';

@Component({
  selector: 'app-graphs',
  templateUrl: './graphs.component.html',
  styleUrls: ['./graphs.component.scss'],
  standalone: false,
})
export class GraphsComponent implements OnInit {
  @ViewChild('chips') chips?: ElementRef<HTMLElement>;

  flexWrap = false;
  isMainnet = this.stateService.isMainnet();

  constructor(
    public stateService: StateService,
    private websocketService: WebsocketService,
    private router: Router,
    private route: ActivatedRoute
  ) { }

  ngOnInit(): void {
    this.websocketService.want(['blocks']);

    if (this.stateService.env.ACCELERATOR === true && (this.stateService.env.MINING_DASHBOARD === true || this.stateService.env.LIGHTNING === true)) {
      this.flexWrap = true;
    }

    handleDemoRedirect(this.route, this.router);
  }

  /** On a phone the row scrolls, so bring the open chart's own chip into view. */
  showActiveChip(active: boolean): void {
    if (!active || !this.stateService.isBrowser) {
      return;
    }
    setTimeout(() => {
      const row = this.chips?.nativeElement;
      const chip = row?.querySelector<HTMLElement>('a.active');
      if (row && chip) {
        row.scrollLeft = chip.offsetLeft - row.offsetLeft - (row.clientWidth - chip.offsetWidth) / 2;
      }
    });
  }

  isLightningRouteDisabled(): boolean {
    return !this.stateService.networkSupportsLightning() && this.router.url.includes('/graphs/lightning');
  }
}
