import { AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, OnInit, ViewChild } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { SeoService } from '@app/services/seo.service';
import { ScriptWorkbenchComponent } from '../intelligence-platform/script-workbench.component';

const TABS = ['descriptor', 'miniscript', 'taproot'];

/** Both entry points use the same real engine contracts and request lifecycle. */
@Component({
  selector: 'app-script-studio',
  templateUrl: './script-studio.component.html',
  standalone: true,
  imports: [ScriptWorkbenchComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScriptStudioComponent implements OnInit, AfterViewInit {
  @ViewChild(ScriptWorkbenchComponent, { static: true }) workbench!: ScriptWorkbenchComponent;

  constructor(seo: SeoService, private route: ActivatedRoute, private host: ElementRef<HTMLElement>) {
    seo.setTitle('Script tools');
  }

  /** /tools/descriptor opens the descriptor tool, not the first tab. */
  ngOnInit(): void {
    const tool = this.route.snapshot.routeConfig?.path?.split('/').pop() ?? '';
    if (TABS.includes(tool)) { this.workbench.selectTab(tool); }
  }

  /** On a phone the tabs scroll sideways, so bring the open one into view. */
  ngAfterViewInit(): void {
    const tab = this.host.nativeElement.querySelector<HTMLElement>('.workbench-tabs .nav-link.active');
    const row = tab?.closest<HTMLElement>('.workbench-tabs');
    if (tab && row) { row.scrollLeft += tab.getBoundingClientRect().right - row.getBoundingClientRect().right + 16; }
  }
}
