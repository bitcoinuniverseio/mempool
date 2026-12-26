import { Component, OnInit } from '@angular/core';
import { SeoService } from '@app/services/seo.service';
import { PwaService } from '@app/universe/pwa/pwa.service';
import { UniverseLocalService } from '@app/universe/universe-local.service';
import { clearStoredData, remembersRecent, setRemembersRecent } from '@app/shared/privacy/browser-data';
import { LEGAL_CONTACT, LEGAL_OPERATOR, LEGAL_UPDATED, OUTSIDE_PARTIES, STORED_ITEMS } from '@app/shared/privacy/privacy-inventory';

@Component({
  selector: 'app-privacy-policy',
  templateUrl: './privacy-policy.component.html',
  styleUrls: ['./privacy-policy.component.scss'],
  standalone: false,
})
export class PrivacyPolicyComponent implements OnInit {
  readonly stored = STORED_ITEMS;
  readonly outside = OUTSIDE_PARTIES;
  readonly operator = LEGAL_OPERATOR;
  readonly contact = LEGAL_CONTACT;
  readonly updated = LEGAL_UPDATED;
  remembers = remembersRecent();
  asking = false;
  cleared = false;

  constructor(private seoService: SeoService, private pwa: PwaService, private local: UniverseLocalService) { }

  ngOnInit(): void {
    this.seoService.setTitle('Privacy');
    this.seoService.setDescription('No accounts, no ads and no trackers. What Universe Explorer stores, what reaches its server, who else is contacted, and your rights.');
  }

  remember(on: boolean): void {
    setRemembersRecent(on);
    if (!on) { this.local.clearRecent(); }
    this.remembers = remembersRecent();
  }

  clear(): void {
    clearStoredData();
    this.local.clearRecent();
    this.asking = false;
    this.cleared = true;
    this.pwa.clearStoredData().catch(() => { this.cleared = false; });
  }
}
