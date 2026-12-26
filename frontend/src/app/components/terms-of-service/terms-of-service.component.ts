import { Component } from '@angular/core';
import { SeoService } from '@app/services/seo.service';
import { LEGAL_CONTACT, LEGAL_OPERATOR, LEGAL_UPDATED } from '@app/shared/privacy/privacy-inventory';

@Component({
  selector: 'app-terms-of-service',
  templateUrl: './terms-of-service.component.html',
  styleUrls: ['./terms-of-service.component.scss'],
  standalone: false,
})
export class TermsOfServiceComponent {
  readonly operator = LEGAL_OPERATOR;
  readonly contact = LEGAL_CONTACT;
  readonly updated = LEGAL_UPDATED;

  constructor(private seoService: SeoService) { }

  ngOnInit(): void {
    this.seoService.setTitle('Terms of use');
    this.seoService.setDescription('Universe Explorer is free and shows no advertising. What it promises, what it does not, and what stays your responsibility.');
  }
}
