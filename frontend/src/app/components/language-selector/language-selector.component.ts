import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, Inject, OnInit } from '@angular/core';
import { UntypedFormBuilder, UntypedFormGroup } from '@angular/forms';
import { languages } from '@app/app.constants';
import { LanguageService } from '@app/services/language.service';

const SUPPORTED_UNIVERSE_LOCALES = new Set(['en', 'es', 'pt', 'zh']);

@Component({
  selector: 'app-language-selector',
  templateUrl: './language-selector.component.html',
  styleUrls: ['./language-selector.component.scss'],
  standalone: false,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LanguageSelectorComponent implements OnInit {
  languageForm: UntypedFormGroup;
  languages = languages.filter((lang) => SUPPORTED_UNIVERSE_LOCALES.has(lang.code));

  constructor(
    @Inject(DOCUMENT) private document: Document,
    private formBuilder: UntypedFormBuilder,
    private languageService: LanguageService,
  ) { }

  ngOnInit() {
    this.languageForm = this.formBuilder.group({
      language: ['en']
    });
    const current = this.languageService.getLanguage();
    this.languageForm.get('language').setValue(SUPPORTED_UNIVERSE_LOCALES.has(current) ? current : 'en');
  }

  changeLanguage() {
    const newLang = this.languageForm.get('language').value;
    this.languageService.setLanguage(newLang);
    const rawUrlPath = this.languageService.stripLanguageFromUrl(null);
    const normalizedPath = rawUrlPath.startsWith('/') ? rawUrlPath : `/${rawUrlPath}`;
    const suffix = `${this.document.location.search || ''}${this.document.location.hash || ''}`;
    this.document.location.href = (newLang !== 'en' ? `/${newLang}` : '') + normalizedPath + suffix;
  }
}
