import type { UiStrings } from '../i18n/strings';
import type { LibraryEntry, OpenedDocument, RecentFileEntry } from './bridge';
import { ICONS } from './icons';

export interface SavedDraftSnapshot {
  path: string;
  fileName: string;
  content: string;
  updatedAt: number;
}

export interface MobileHomeRenderModel {
  strings: UiStrings;
  currentDoc: OpenedDocument | null;
  savedDraft: SavedDraftSnapshot | null;
  recentFiles: RecentFileEntry[];
  libraryDocs: LibraryEntry[];
  conversionBadgeText: string | null;
  onResumeDoc: () => void;
  onRestoreDraft: () => void;
  onDiscardDraft: () => void;
  onOpenFile: () => void;
  onNewNote: () => void;
  onOpenTemplates: () => void;
  onOpenConvert: () => void;
  onOpenPath: (path: string) => void;
  onShareLibraryDoc: (path: string) => void;
  onRemoveRecent: (path: string) => void;
  onClearRecent: () => void;
  onDeleteLibraryDoc: (path: string, name: string) => void;
}

function formatByteSize(bytes: number): string {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

function formatShortDate(ms: number, locale: 'en' | 'fa'): string {
  if (!ms) return '';
  try {
    return new Intl.DateTimeFormat(locale === 'fa' ? 'fa-IR' : 'en-US', {
      month: 'short',
      day: 'numeric',
    }).format(new Date(ms));
  } catch {
    return '';
  }
}

export function renderMobileHomeView(
  container: HTMLElement,
  m: MobileHomeRenderModel,
): void {
  const s = m.strings;
  container.innerHTML = '';

  const card = document.createElement('div');
  card.className = 'empty-card mobile-home';
  card.dir = s.chromeDir;

  // 1. Auto-Draft Recovery Banner (if Android killed app with unsaved edits)
  if (!m.currentDoc && m.savedDraft) {
    const draftBar = document.createElement('div');
    draftBar.className = 'home-draft-card';
    draftBar.dataset.draftBanner = 'true';

    const draftInfo = document.createElement('div');
    draftInfo.className = 'home-draft-info';
    const draftTitle = document.createElement('strong');
    draftTitle.textContent = s.draftRecoveryTitle + ' ' + m.savedDraft.fileName;
    draftInfo.appendChild(draftTitle);

    const draftActions = document.createElement('div');
    draftActions.className = 'home-draft-actions';

    const restoreBtn = document.createElement('button');
    restoreBtn.type = 'button';
    restoreBtn.className = 'primary-btn home-draft-btn';
    restoreBtn.dataset.action = 'restore-draft';
    restoreBtn.textContent = s.draftRestoreBtn;
    restoreBtn.addEventListener('click', m.onRestoreDraft);

    const discardBtn = document.createElement('button');
    discardBtn.type = 'button';
    discardBtn.className = 'pill-btn home-draft-btn';
    discardBtn.dataset.action = 'discard-draft';
    discardBtn.textContent = s.draftDiscardBtn;
    discardBtn.addEventListener('click', m.onDiscardDraft);

    draftActions.append(restoreBtn, discardBtn);
    draftBar.append(draftInfo, draftActions);
    card.appendChild(draftBar);
  }

  // 2. Active Document Resume Banner
  if (m.currentDoc) {
    const resumeBar = document.createElement('div');
    resumeBar.className = 'home-resume-bar';
    const resumeBtn = document.createElement('button');
    resumeBtn.type = 'button';
    resumeBtn.className = 'home-resume-btn';
    resumeBtn.dataset.action = 'resume-doc';
    resumeBtn.innerHTML =
      ICONS.book +
      '<span class="home-resume-text">' +
      s.resumeDocPrefix +
      m.currentDoc.fileName +
      '</span>';
    resumeBtn.addEventListener('click', m.onResumeDoc);
    resumeBar.appendChild(resumeBtn);
    card.appendChild(resumeBar);
  }

  // 3. Material 3 Hero Action Card
  const hero = document.createElement('section');
  hero.className = 'empty-drop-zone home-hero-card';

  const heroTop = document.createElement('div');
  heroTop.className = 'home-hero-head';

  const iconBox = document.createElement('div');
  iconBox.className = 'empty-icon';
  iconBox.innerHTML = ICONS.document;

  const titles = document.createElement('div');
  titles.className = 'home-hero-titles';

  const pTitle = document.createElement('h1');
  pTitle.className = 'empty-title-primary';
  pTitle.textContent = s.emptyPrimary;

  const hint = document.createElement('p');
  hint.className = 'empty-hint';
  hint.textContent = s.emptyHint;

  titles.append(pTitle, hint);
  heroTop.append(iconBox, titles);

  const actionsGrid = document.createElement('div');
  actionsGrid.className = 'home-quick-grid';

  const openBtn = document.createElement('button');
  openBtn.type = 'button';
  openBtn.className = 'home-tile is-primary';
  openBtn.innerHTML = ICONS.folderOpen + '<span>' + s.openFile + '</span>';
  openBtn.addEventListener('click', m.onOpenFile);

  const newBtn = document.createElement('button');
  newBtn.type = 'button';
  newBtn.className = 'home-tile';
  newBtn.innerHTML = ICONS.newDoc + '<span>' + s.newNoteBtn + '</span>';
  newBtn.addEventListener('click', m.onNewNote);

  const convBtn = document.createElement('button');
  convBtn.type = 'button';
  convBtn.className = 'home-tile';
  convBtn.innerHTML =
    ICONS.convert +
    '<span>' +
    s.convertBtn +
    (m.conversionBadgeText ? ' (' + m.conversionBadgeText + ')' : '') +
    '</span>';
  convBtn.addEventListener('click', m.onOpenConvert);

  const tplBtn = document.createElement('button');
  tplBtn.type = 'button';
  tplBtn.className = 'home-tile';
  tplBtn.innerHTML = ICONS.templates + '<span>' + s.templatesBtn + '</span>';
  tplBtn.addEventListener('click', m.onOpenTemplates);

  actionsGrid.append(openBtn, newBtn, convBtn, tplBtn);
  hero.append(heroTop, actionsGrid);
  card.appendChild(hero);

  // 4. Varaq Local Library Section (with Live Search & Quick Share)
  const libSec = document.createElement('section');
  libSec.className = 'recent-section library-section';

  const libHead = document.createElement('div');
  libHead.className = 'recent-header';
  const libTitle = document.createElement('span');
  libTitle.textContent = s.libraryTitle;
  const libCount = document.createElement('span');
  libCount.className = 'section-count-badge';
  libCount.textContent = String(m.libraryDocs.length);
  libHead.append(libTitle, libCount);
  libSec.appendChild(libHead);

  if (m.libraryDocs.length === 0) {
    const emptyLib = document.createElement('p');
    emptyLib.className = 'library-empty-note';
    emptyLib.textContent = s.libraryEmpty;
    libSec.appendChild(emptyLib);
  } else {
    const listWrap = document.createElement('div');
    listWrap.className = 'library-list-wrap';

    const renderLibraryItems = (query: string): void => {
      listWrap.innerHTML = '';
      const q = query.trim().toLowerCase();
      const filtered = q
        ? m.libraryDocs.filter((d) => d.name.toLowerCase().includes(q))
        : m.libraryDocs;
      libCount.textContent = q
        ? filtered.length + '/' + m.libraryDocs.length
        : String(m.libraryDocs.length);

      if (filtered.length === 0) {
        const noMatch = document.createElement('p');
        noMatch.className = 'library-empty-note';
        noMatch.textContent = s.libraryNoMatch;
        listWrap.appendChild(noMatch);
        return;
      }

      const list = document.createElement('ul');
      list.className = 'recent-list';
      for (const entry of filtered) {
        const li = document.createElement('li');
        li.className = 'recent-item';

        const openDocBtn = document.createElement('button');
        openDocBtn.type = 'button';
        openDocBtn.className = 'recent-open-btn';
        openDocBtn.addEventListener('click', () => m.onOpenPath(entry.path));

        const nameEl = document.createElement('span');
        nameEl.className = 'recent-name';
        nameEl.textContent = entry.name;

        const metaEl = document.createElement('span');
        metaEl.className = 'recent-path';
        const dateTxt = formatShortDate(entry.modifiedMs, s.locale);
        metaEl.textContent =
          formatByteSize(entry.sizeBytes) + (dateTxt ? '  •  ' + dateTxt : '');

        openDocBtn.append(nameEl, metaEl);

        const rowActions = document.createElement('div');
        rowActions.className = 'library-row-actions';

        const shareBtn = document.createElement('button');
        shareBtn.type = 'button';
        shareBtn.className = 'recent-remove-btn library-share-btn';
        shareBtn.setAttribute('aria-label', s.shareBtn);
        shareBtn.innerHTML = ICONS.share;
        shareBtn.addEventListener('click', () => m.onShareLibraryDoc(entry.path));

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'recent-remove-btn';
        delBtn.setAttribute('aria-label', s.deleteDocBtn);
        delBtn.innerHTML = ICONS.trash;
        delBtn.addEventListener('click', () => m.onDeleteLibraryDoc(entry.path, entry.name));

        rowActions.append(shareBtn, delBtn);
        li.append(openDocBtn, rowActions);
        list.appendChild(li);
      }
      listWrap.appendChild(list);
    };

    if (m.libraryDocs.length >= 3) {
      const searchWrap = document.createElement('div');
      searchWrap.className = 'home-search-wrap';
      const searchIcon = document.createElement('span');
      searchIcon.className = 'home-search-icon';
      searchIcon.innerHTML = ICONS.search;
      const searchInput = document.createElement('input');
      searchInput.type = 'search';
      searchInput.className = 'home-search-input';
      searchInput.placeholder = s.librarySearchPlaceholder;
      searchInput.setAttribute('aria-label', s.librarySearchPlaceholder);
      searchInput.addEventListener('input', () => renderLibraryItems(searchInput.value));
      searchWrap.append(searchIcon, searchInput);
      libSec.appendChild(searchWrap);
    }

    renderLibraryItems('');
    libSec.appendChild(listWrap);
  }
  card.appendChild(libSec);

  // 5. Recent Files Section
  if (m.recentFiles.length > 0) {
    const recentSec = document.createElement('section');
    recentSec.className = 'recent-section';

    const recentHead = document.createElement('div');
    recentHead.className = 'recent-header';
    const titleSpan = document.createElement('span');
    titleSpan.textContent = s.recentFiles;

    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'link-btn';
    clearBtn.textContent = s.clearRecent;
    clearBtn.addEventListener('click', m.onClearRecent);
    recentHead.append(titleSpan, clearBtn);

    const list = document.createElement('ul');
    list.className = 'recent-list';

    for (const entry of m.recentFiles) {
      const li = document.createElement('li');
      li.className = 'recent-item';

      const openRecent = document.createElement('button');
      openRecent.type = 'button';
      openRecent.className = 'recent-open-btn';
      openRecent.addEventListener('click', () => m.onOpenPath(entry.path));

      const nameEl = document.createElement('span');
      nameEl.className = 'recent-name';
      nameEl.textContent = entry.name;

      const pathEl = document.createElement('span');
      pathEl.className = 'recent-path';
      pathEl.textContent = entry.path;

      openRecent.append(nameEl, pathEl);

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'recent-remove-btn';
      removeBtn.setAttribute('aria-label', s.removeRecent);
      removeBtn.innerHTML = ICONS.close;
      removeBtn.addEventListener('click', () => m.onRemoveRecent(entry.path));

      li.append(openRecent, removeBtn);
      list.appendChild(li);
    }

    recentSec.append(recentHead, list);
    card.appendChild(recentSec);
  }

  // 6. Android Share Tip Footer
  const tipEl = document.createElement('p');
  tipEl.className = 'home-share-tip';
  tipEl.textContent = s.makeDefaultHint;
  card.appendChild(tipEl);

  container.appendChild(card);
}
