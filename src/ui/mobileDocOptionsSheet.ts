import type { UiStrings } from '../i18n/strings';
import type { DirectionMode } from '../markdown/bidi';
import { triggerHaptic } from './bridge';
import { ICONS } from './icons';
import { showCustomBottomSheet } from './modals';

export type UiLanguagePref = 'auto' | 'fa' | 'en';

export interface MobileDocOptionsModel {
  strings: UiStrings;
  docTitle: string;
  directionMode: DirectionMode;
  themeMode: 'auto' | 'light' | 'dark';
  uiLang: UiLanguagePref;
  zoom: number;
  hasDocument: boolean;
  onDirectionChange: (mode: DirectionMode) => void;
  onThemeChange: (mode: 'auto' | 'light' | 'dark') => void;
  onLangChange: (lang: UiLanguagePref) => void;
  onZoomChange: (zoom: number) => void;
  onFind: () => void;
  onSaveAs: () => void;
  onExportHtml: () => void;
  onShare: () => void;
  onPrint: () => void;
  onTemplates: () => void;
  onOpenConvert: () => void;
  onExit: () => void;
}

export function showMobileDocOptionsSheet(m: MobileDocOptionsModel): void {
  const s = m.strings;
  showCustomBottomSheet(
    m.hasDocument ? m.docTitle : s.moreBtn,
    m.hasDocument ? s.moreBtn : null,
    s.chromeDir,
    (body, close) => {
      const sheetWrap = document.createElement('div');
      sheetWrap.className = 'options-sheet-content';

      // 1. Direction Control (Auto / LTR / RTL)
      if (m.hasDocument) {
        const dirRow = document.createElement('div');
        dirRow.className = 'options-group';
        const dirLbl = document.createElement('span');
        dirLbl.className = 'options-group-label';
        dirLbl.textContent = s.directionGroupLabel;

        const dirSeg = document.createElement('div');
        dirSeg.className = 'segmented options-segmented';
        dirSeg.dir = 'ltr';

        const dirChoices: Array<{ mode: DirectionMode; label: string }> = [
          { mode: 'auto', label: s.directionAuto },
          { mode: 'ltr', label: s.directionLtr },
          { mode: 'rtl', label: s.directionRtl },
        ];
        const dirBtns: HTMLButtonElement[] = [];
        for (const ch of dirChoices) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'segmented-btn';
          btn.textContent = ch.label;
          btn.setAttribute('aria-pressed', String(m.directionMode === ch.mode));
          btn.addEventListener('click', () => {
            triggerHaptic('tap');
            m.onDirectionChange(ch.mode);
            for (const b of dirBtns) b.setAttribute('aria-pressed', String(b === btn));
          });
          dirBtns.push(btn);
          dirSeg.appendChild(btn);
        }
        dirRow.append(dirLbl, dirSeg);
        sheetWrap.appendChild(dirRow);
      }

      // 2. Theme Selector (System / Light / Dark)
      const themeRow = document.createElement('div');
      themeRow.className = 'options-group';
      const themeLbl = document.createElement('span');
      themeLbl.className = 'options-group-label';
      themeLbl.textContent = s.themeButtonTitle;

      const themeSeg = document.createElement('div');
      themeSeg.className = 'segmented options-segmented';
      themeSeg.dir = 'ltr';

      const themeChoices: Array<{ mode: 'auto' | 'light' | 'dark'; label: string }> = [
        { mode: 'auto', label: s.themeAuto },
        { mode: 'light', label: s.themeLight },
        { mode: 'dark', label: s.themeDark },
      ];
      const themeBtns: HTMLButtonElement[] = [];
      for (const ch of themeChoices) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'segmented-btn';
        btn.textContent = ch.label;
        btn.setAttribute('aria-pressed', String(m.themeMode === ch.mode));
        btn.addEventListener('click', () => {
          triggerHaptic('tap');
          m.onThemeChange(ch.mode);
          for (const b of themeBtns) b.setAttribute('aria-pressed', String(b === btn));
        });
        themeBtns.push(btn);
        themeSeg.appendChild(btn);
      }
      themeRow.append(themeLbl, themeSeg);
      sheetWrap.appendChild(themeRow);

      // 3. App Language Selector (System / فارسی / English)
      const langRow = document.createElement('div');
      langRow.className = 'options-group';
      const langLbl = document.createElement('span');
      langLbl.className = 'options-group-label';
      langLbl.textContent = s.languageGroupLabel;

      const langSeg = document.createElement('div');
      langSeg.className = 'segmented options-segmented';
      langSeg.dir = 'ltr';

      const langChoices: Array<{ lang: UiLanguagePref; label: string }> = [
        { lang: 'auto', label: s.languageAuto },
        { lang: 'fa', label: 'فارسی' },
        { lang: 'en', label: 'English' },
      ];
      for (const ch of langChoices) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'segmented-btn';
        btn.dataset.langChoice = ch.lang;
        btn.textContent = ch.label;
        btn.setAttribute('aria-pressed', String(m.uiLang === ch.lang));
        btn.addEventListener('click', () => {
          triggerHaptic('tap');
          close();
          m.onLangChange(ch.lang);
        });
        langSeg.appendChild(btn);
      }
      langRow.append(langLbl, langSeg);
      sheetWrap.appendChild(langRow);

      // 4. Text Size Stepper
      if (m.hasDocument) {
        let curZoom = m.zoom;
        const zoomRow = document.createElement('div');
        zoomRow.className = 'options-group is-inline';
        const zoomLbl = document.createElement('span');
        zoomLbl.className = 'options-group-label';
        zoomLbl.textContent = s.textSizeLabel;

        const stepper = document.createElement('div');
        stepper.className = 'options-zoom-stepper';
        stepper.dir = 'ltr';

        const minus = document.createElement('button');
        minus.type = 'button';
        minus.className = 'icon-btn';
        minus.innerHTML = ICONS.minus;

        const valBtn = document.createElement('button');
        valBtn.type = 'button';
        valBtn.className = 'zoom-value-btn';
        valBtn.textContent = Math.round(curZoom * 100) + '%';

        const plus = document.createElement('button');
        plus.type = 'button';
        plus.className = 'icon-btn';
        plus.innerHTML = ICONS.plus;

        const applyZ = (next: number): void => {
          curZoom = Math.min(2.0, Math.max(0.75, Math.round(next * 100) / 100));
          valBtn.textContent = Math.round(curZoom * 100) + '%';
          triggerHaptic('tap');
          m.onZoomChange(curZoom);
        };
        minus.addEventListener('click', () => applyZ(curZoom - 0.1));
        plus.addEventListener('click', () => applyZ(curZoom + 0.1));
        valBtn.addEventListener('click', () => applyZ(1.0));

        stepper.append(minus, valBtn, plus);
        zoomRow.append(zoomLbl, stepper);
        sheetWrap.appendChild(zoomRow);
      }

      // 5. Document Actions List
      const list = document.createElement('div');
      list.className = 'options-action-list';

      const addAction = (icon: string, label: string, fn: () => void): void => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'options-action-row';
        btn.innerHTML = icon + '<span>' + label + '</span>';
        btn.addEventListener('click', () => {
          triggerHaptic('tap');
          close();
          fn();
        });
        list.appendChild(btn);
      };

      if (m.hasDocument) {
        addAction(ICONS.search, s.findPlaceholder, m.onFind);
        addAction(ICONS.save, s.saveAsBtn, m.onSaveAs);
        addAction(ICONS.share, s.shareBtn, m.onShare);
        addAction(ICONS.exportHtml, s.exportHtmlBtn, m.onExportHtml);
        addAction(ICONS.print, s.printBtn, m.onPrint);
        addAction(ICONS.templates, s.templatesBtn, m.onTemplates);
      }
      addAction(ICONS.convert, s.convertBtn, m.onOpenConvert);
      addAction(ICONS.exit, s.exitBtn, m.onExit);

      sheetWrap.appendChild(list);
      body.appendChild(sheetWrap);
    },
    s.modalCancel,
  );
}
