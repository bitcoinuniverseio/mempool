import { Component, OnInit } from '@angular/core';
import { SeoService } from '@app/services/seo.service';
import { PwaService } from '@app/universe/pwa/pwa.service';
import { UniverseLocalService } from '@app/universe/universe-local.service';
import { clearStoredData, remembersRecent } from '@app/shared/privacy/browser-data';
import { LEGAL_CONTACT, LEGAL_OPERATOR, LEGAL_UPDATED, LOGS_DELETED_WITHIN, STATISTICS_DELETED_WITHIN, OUTSIDE_PARTIES, STORED_ITEMS } from '@app/shared/privacy/privacy-inventory';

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
  readonly logsWithin = LOGS_DELETED_WITHIN;
  readonly statisticsWithin = STATISTICS_DELETED_WITHIN;
  remembers = remembersRecent();
  asking = false;
  cleared = false;

  constructor(private seoService: SeoService, private pwa: PwaService, private local: UniverseLocalService) { }

  ngOnInit(): void {
    this.seoService.setTitle('Privacy');
    this.seoService.setDescription('No accounts, no ads and no trackers. What Universe Explorer stores, what reaches its server, who else is contacted, and your rights.');
  }

  remember(on: boolean): void {
    this.local.rememberRecent(on);
    this.remembers = remembersRecent();
  }

  clear(): void {
    clearStoredData();
    this.local.clearRecent();
    this.asking = false;
    this.cleared = true;
    this.remembers = false;
    this.pwa.clearStoredData().catch(() => { this.cleared = false; });
  }
}
