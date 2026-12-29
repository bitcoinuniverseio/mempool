import { ChangeDetectionStrategy, Component, OnInit, ViewChild } from '@angular/core';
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
export class ScriptStudioComponent implements OnInit {
  @ViewChild(ScriptWorkbenchComponent, { static: true }) workbench!: ScriptWorkbenchComponent;

  constructor(seo: SeoService, private route: ActivatedRoute) {
    seo.setTitle('Script tools');
  }

  /** /tools/descriptor opens the descriptor tool, not the first tab. */
  ngOnInit(): void {
    const tool = this.route.snapshot.routeConfig?.path?.split('/').pop() ?? '';
    if (TABS.includes(tool)) { this.workbench.selectTab(tool); }
  }
}
