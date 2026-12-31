import { APP_NAME } from '../appConfig';
import { getUiStrings, resolveUiLocale, type UiStrings } from '../i18n/strings';
import type { DirectionMode } from '../markdown/bidi';
import { renderMarkdown, type HeadingItem } from '../markdown/renderer';
import {
  assetUrlForPath,
  cancelConversion,
  clearConvertInboxNative,
  clearRecentFiles,
  consumePendingNativeEvents,
  deleteLibraryDocument,
  exitAppNative,
  getCurrentNativeInsets,
  getStartupContext,
  isAndroidNative,
  isTauriRuntime,
  listLibraryDocuments,
  onConvertDone,
  onConvertItem,
  onConvertProgress,
  onNativeCancelConversion,
  onNativeIncomingFiles,
  onNativeIncomingText,
  onNativeInsets,
  openExternalUrl,
  openMarkdownFile,
  pickConvertFilesDialog,
  pickConvertFolderDialog,
  pickMarkdownFileDialog,
  printDocumentNative,
  registerAndroidBackHandler,
  removeRecentFile,
  requestNativeInsetsRefresh,
  resolveAndOpenRelative,
  revealInExplorer,
  setFileDirection,
  setFileScroll,
  setWindowAppearance,
  setWindowTitle,
  shareFileNative,
  startConversion,
  startConversionNotification,
  stopConversionNotification,
  triggerHaptic,
  updateConversionNotification,
  updatePreferences,
  type LibraryEntry,
  type NativeInsets,
  type OpenedDocument,
  type PersistedState,
} from './bridge';
import { ConvertPanel } from './convertPanel';
import { FindController, formatFindStatus } from './find';
import { ICONS } from './icons';
import { showMobileDocOptionsSheet, type UiLanguagePref } from './mobileDocOptionsSheet';
import { renderMobileHomeView, type SavedDraftSnapshot } from './mobileHomeView';
import { closeTopModalSheet, hasOpenModalSheet, showConfirmBottomSheet } from './modals';
import { StudioController, type WorkspaceMode } from './studioController';

const LOCAL_SCROLL_STORAGE_KEY = 'varaq_reading_scroll_v1';
const LOCAL_LANG_STORAGE_KEY = 'varaq_ui_lang_v1';
const LOCAL_DRAFT_STORAGE_KEY = 'varaq_autodraft_v1';
const MAX_DRAFT_CHARS = 1_500_000;

function normalizeKey(path: string): string {
  return path.replace(/\\/g, '/').toLowerCase();
}

function fileNameScrollKey(fileName: string): string {
  return '__name__::' + fileName.trim().toLowerCase();
}

function safeDecodeUri(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function readLocalScrollMap(): Record<string, number> {
  try {
    const raw = window.localStorage.getItem(LOCAL_SCROLL_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
        out[k] = v;
      }
    }
    return out;
  } catch {
    return {};
  }
}

function writeLocalScrollEntry(keys: string[], pos: number): void {
  try {
    const map = readLocalScrollMap();
    for (const key of keys) {
      if (!key) continue;
      if (pos <= 4) {
        delete map[key];
      } else {
        map[key] = pos;
      }
    }
    const entries = Object.entries(map);
    const trimmed = entries.length > 160 ? Object.fromEntries(entries.slice(-160)) : map;
    window.localStorage.setItem(LOCAL_SCROLL_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota errors
  }
}

function readUiLangPref(): UiLanguagePref {
  try {
    const v = window.localStorage.getItem(LOCAL_LANG_STORAGE_KEY);
    if (v === 'fa' || v === 'en' || v === 'auto') return v;
  } catch {
    // Ignore
  }
  return 'auto';
}

function writeUiLangPref(lang: UiLanguagePref): void {
  try {
    window.localStorage.setItem(LOCAL_LANG_STORAGE_KEY, lang);
  } catch {
    // Ignore
  }
}

function readSavedDraft(): SavedDraftSnapshot | null {
  try {
    const raw = window.localStorage.getItem(LOCAL_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const obj = JSON.parse(raw) as Partial<SavedDraftSnapshot>;
    if (typeof obj.content === 'string' && obj.content.trim().length > 0) {
      return {
        path: typeof obj.path === 'string' ? obj.path : '',
        fileName: typeof obj.fileName === 'string' && obj.fileName ? obj.fileName : 'Untitled.md',
        content: obj.content,
        updatedAt: typeof obj.updatedAt === 'number' ? obj.updatedAt : Date.now(),
      };
    }
  } catch {
    // Ignore corrupt draft
  }
  return null;
}

function writeSavedDraft(doc: OpenedDocument | null): void {
  try {
    if (!doc || doc.content.trim().length === 0 || doc.content.length > MAX_DRAFT_CHARS) {
      window.localStorage.removeItem(LOCAL_DRAFT_STORAGE_KEY);
      return;
    }
    const snap: SavedDraftSnapshot = {
      path: doc.path,
      fileName: doc.fileName,
      content: doc.content,
      updatedAt: Date.now(),
    };
    window.localStorage.setItem(LOCAL_DRAFT_STORAGE_KEY, JSON.stringify(snap));
  } catch {
    // Ignore storage quota errors
  }
}

function clearSavedDraft(): void {
  try {
    window.localStorage.removeItem(LOCAL_DRAFT_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export class VaraqApp {
  private root: HTMLElement;
  private strings: UiStrings;
  private systemLocale: string | undefined = undefined;
  private uiLang: UiLanguagePref = readUiLangPref();
  private persisted: PersistedState = {
    recentFiles: [],
    perFileDirection: {},
    perFileScroll: {},
    theme: 'auto',
    zoom: 1,
    sidebarOpen: true,
    sidebarWidth: 288,
    overwriteExisting: true,
  };

  private libraryDir = '';
  private libraryDocs: LibraryEntry[] = [];
  private currentDoc: OpenedDocument | null = null;
  private lastRenderedDocPath: string | null = null;
  private currentHeadings: HeadingItem[] = [];
  private copiedHeadingIds = new Set<string>();
  private lastCopiedHeadingId: string | null = null;
  private activeOutlineId: string | null = null;
  private scrollSaveTimer: number | null = null;
  private draftSaveTimer: number | null = null;
  private previewStale = false;
  private directionMode: DirectionMode = 'auto';
  private workspaceMode: WorkspaceMode = 'read';
  private convertOpen = false;
  private homeOpen = false;
  private conversionActive = false;
  private conversionBadgeText: string | null = null;
  private autoOpenSingleConvert = false;
  private pendingAutoOpenTarget: string | null = null;
  private darkMedia =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)')
      : null;
  private findCtrl = new FindController();
  private findQuery = '';
  private toastTimer: number | null = null;
  private scrollRafPending = false;
  private globalEventsBound = false;

  // DOM references
  private shellEl!: HTMLElement;
  private docSubbarEl!: HTMLElement;
  private homeBtn!: HTMLButtonElement;
  private filenameEl!: HTMLElement;
  private docControlsEl!: HTMLElement;
  private homeExitBtn!: HTMLButtonElement;
  private modeReadBtn!: HTMLButtonElement;
  private modeSplitBtn!: HTMLButtonElement;
  private modeEditBtn!: HTMLButtonElement;
  private outlineToggleBtn!: HTMLButtonElement;
  private outlineChipLabelEl!: HTMLElement;
  private zoomValueBtn!: HTMLButtonElement;
  private readProgressBarEl!: HTMLElement;
  private moreBtn!: HTMLButtonElement;
  private workspaceEl!: HTMLElement;
  private sidebarEl!: HTMLElement;
  private sidebarBackdropEl!: HTMLElement;
  private outlineListEl!: HTMLUListElement;
  private outlineEmptyEl!: HTMLElement;
  private outlineResetBtn!: HTMLButtonElement;
  private scrollerEl!: HTMLElement;
  private articleEl!: HTMLElement;
  private emptyStateEl!: HTMLElement;
  private findBarEl!: HTMLElement;
  private findInputEl!: HTMLInputElement;
  private findCountEl!: HTMLElement;
  private toastEl!: HTMLElement;

  private studio!: StudioController;
  private convertPanel!: ConvertPanel;

  constructor(root: HTMLElement) {
    this.root = root;
    this.strings = this.resolveStrings();
  }

  private resolveStrings(): UiStrings {
    const loc = this.uiLang === 'auto' ? resolveUiLocale(this.systemLocale) : this.uiLang;
    return getUiStrings(loc);
  }

  private isCompactViewport(): boolean {
    if (typeof window === 'undefined') return true;
    return window.innerWidth < 720;
  }

  private applyNativeInsets(insets: NativeInsets | null): void {
    if (!insets) return;
    const rootStyle = document.documentElement.style;
    rootStyle.setProperty('--safe-top', insets.top + 'px');
    rootStyle.setProperty('--safe-bottom', insets.bottom + 'px');
    rootStyle.setProperty('--safe-left', insets.left + 'px');
    rootStyle.setProperty('--safe-right', insets.right + 'px');
    rootStyle.setProperty('--ime-height', insets.ime + 'px');
    if (this.shellEl) {
      this.shellEl.dataset.keyboardOpen = String(insets.ime > 80);
    }
  }

  public async init(): Promise<void> {
    let initialFile: string | null = null;

    if (isTauriRuntime()) {
      try {
        const ctx = await getStartupContext();
        this.persisted = {
          ...this.persisted,
          ...ctx.persisted,
          perFileScroll: {
            ...readLocalScrollMap(),
            ...(ctx.persisted.perFileScroll || {}),
          },
          overwriteExisting: ctx.persisted.overwriteExisting ?? true,
        };
        this.libraryDir = ctx.libraryDir || '';
        this.systemLocale = ctx.systemLocale;
        this.strings = this.resolveStrings();
        initialFile = ctx.initialFile;
        this.libraryDocs = await listLibraryDocuments().catch(() => []);
      } catch {
        this.persisted.perFileScroll = readLocalScrollMap();
      }
    } else {
      this.persisted.perFileScroll = readLocalScrollMap();
    }

    if (this.isCompactViewport()) {
      this.persisted.sidebarOpen = false;
    }

    // Note: Do NOT clear convert_inbox on startup because an incoming Telegram/File Manager
    // ACTION_VIEW PDF/EPUB may already be staged there waiting for consumePendingNativeEvents().

    this.buildDom();
    this.bindDomEvents();
    this.bindGlobalEvents();
    this.applyNativeInsets(getCurrentNativeInsets());
    requestNativeInsetsRefresh();
    window.setTimeout(() => {
      this.applyNativeInsets(getCurrentNativeInsets());
      requestNativeInsetsRefresh();
    }, 250);

    this.applyZoom(this.persisted.zoom, false);
    await this.applyTheme(this.persisted.theme, false);

    if (initialFile) {
      await this.loadFileFromPath(initialFile);
    } else {
      this.renderEmptyState();
    }

    consumePendingNativeEvents();
  }

  public setUiLanguage(lang: UiLanguagePref): void {
    if (this.uiLang === lang) return;
    this.uiLang = lang;
    writeUiLangPref(lang);
    this.strings = this.resolveStrings();

    this.syncEditorToCurrentDoc();
    const savedDoc = this.currentDoc;
    const wasDirty = this.studio ? this.studio.isDirty() : false;
    const prevMode = this.workspaceMode;
    const wasHome = this.homeOpen;
    const wasConvert = this.convertOpen;
    const prevScroll = this.scrollerEl ? this.scrollerEl.scrollTop : 0;

    this.buildDom();
    this.bindDomEvents();
    this.applyNativeInsets(getCurrentNativeInsets());
    this.applyZoom(this.persisted.zoom, false);

    if (wasConvert) {
      this.openConvertView();
    } else if (savedDoc && !wasHome) {
      this.currentDoc = savedDoc;
      this.studio.setDirty(wasDirty);
      this.renderDocument(false, true);
      this.setWorkspaceMode(prevMode);
      this.scrollerEl.scrollTop = prevScroll;
      this.updateReadingProgress();
    } else {
      this.currentDoc = savedDoc;
      this.studio.setDirty(wasDirty);
      this.renderEmptyState(Boolean(savedDoc));
    }
  }

  private syncShellViewState(): void {
    const isEmpty = !this.convertOpen && (this.homeOpen || !this.currentDoc);
    if (this.convertOpen) {
      this.shellEl.dataset.view = 'convert';
    } else if (isEmpty) {
      this.shellEl.dataset.view = 'empty';
    } else if (this.workspaceMode === 'read') {
      this.shellEl.dataset.view = 'read';
    } else {
      this.shellEl.dataset.view = 'studio';
    }

    if (isEmpty) {
      this.homeBtn.innerHTML = ICONS.home;
      this.homeBtn.setAttribute('aria-label', this.strings.homeBtn);
      this.homeBtn.title = this.strings.homeBtn;
      this.homeBtn.dataset.active = 'true';
    } else {
      this.homeBtn.innerHTML = ICONS.backArrow;
      this.homeBtn.setAttribute('aria-label', this.strings.backToHome);
      this.homeBtn.title = this.strings.backToHome;
      this.homeBtn.dataset.active = 'false';
    }

    const inDoc = Boolean(this.currentDoc && !this.homeOpen && !this.convertOpen);
    this.docSubbarEl.hidden = !inDoc;
    this.homeExitBtn.hidden = !isEmpty;
  }

  private buildDom(): void {
    const s = this.strings;
    this.root.innerHTML = '';

    const shell = document.createElement('div');
    shell.className = 'app-shell';
    shell.dataset.view = 'empty';
    shell.dataset.platform = isAndroidNative() ? 'android' : 'web';

    // ==================== ROW 1: Material 3 Top App Bar ====================
    const toolbar = document.createElement('header');
    toolbar.className = 'toolbar';
    toolbar.setAttribute('role', 'toolbar');
    toolbar.dir = 'ltr';

    const startGroup = document.createElement('div');
    startGroup.className = 'toolbar-start';

    this.homeBtn = document.createElement('button');
    this.homeBtn.type = 'button';
    this.homeBtn.className = 'icon-btn toolbar-home-btn';
    this.homeBtn.dataset.action = 'home';
    this.homeBtn.dataset.active = 'true';
    this.homeBtn.title = s.homeTooltip;
    this.homeBtn.setAttribute('aria-label', s.homeBtn);
    this.homeBtn.innerHTML = ICONS.home;
    this.homeBtn.addEventListener('click', () => {
      triggerHaptic('tap');
      if (this.convertOpen) {
        this.closeConvertView();
      } else {
        this.goHome();
      }
    });

    const titleWrap = document.createElement('div');
    titleWrap.className = 'toolbar-title-wrap';
    this.filenameEl = document.createElement('span');
    this.filenameEl.className = 'toolbar-filename';
    this.filenameEl.textContent = APP_NAME;
    titleWrap.appendChild(this.filenameEl);

    startGroup.append(this.homeBtn, titleWrap);

    const endGroup = document.createElement('div');
    endGroup.className = 'toolbar-end';

    const docControls = document.createElement('div');
    docControls.className = 'toolbar-doc-controls';
    docControls.hidden = true;

    const modeSeg = document.createElement('div');
    modeSeg.className = 'segmented mode-segmented';
    modeSeg.setAttribute('role', 'group');
    modeSeg.setAttribute('aria-label', s.modeGroupLabel);

    const mkModeBtn = (label: string, mode: WorkspaceMode): HTMLButtonElement => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'segmented-btn';
      btn.dataset.modeBtn = mode;
      btn.textContent = label;
      btn.setAttribute('aria-pressed', String(mode === 'read'));
      btn.addEventListener('click', () => {
        triggerHaptic('tap');
        this.setWorkspaceMode(mode);
      });
      return btn;
    };

    this.modeReadBtn = mkModeBtn(s.modeRead, 'read');
    this.modeSplitBtn = mkModeBtn(s.modeSplit, 'split');
    this.modeEditBtn = mkModeBtn(s.modeEdit, 'edit');
    modeSeg.append(this.modeReadBtn, this.modeSplitBtn, this.modeEditBtn);
    docControls.append(modeSeg);

    this.homeExitBtn = document.createElement('button');
    this.homeExitBtn.type = 'button';
    this.homeExitBtn.className = 'pill-btn toolbar-exit-btn';
    this.homeExitBtn.dataset.action = 'exit-app';
    this.homeExitBtn.setAttribute('aria-label', s.exitBtn);
    this.homeExitBtn.innerHTML = ICONS.exit + '<span>' + s.exitBtn + '</span>';
    this.homeExitBtn.addEventListener('click', () => {
      triggerHaptic('tap');
      void this.handleExitApp();
    });

    this.moreBtn = document.createElement('button');
    this.moreBtn.type = 'button';
    this.moreBtn.className = 'icon-btn';
    this.moreBtn.dataset.action = 'more-options';
    this.moreBtn.setAttribute('aria-label', s.moreBtn);
    this.moreBtn.innerHTML = ICONS.moreVert;
    this.moreBtn.addEventListener('click', () => {
      triggerHaptic('tap');
      this.openOptionsSheet();
    });

    endGroup.append(docControls, this.homeExitBtn, this.moreBtn);
    toolbar.append(startGroup, endGroup);

    // ==================== ROW 2: Always-Docked Document Utility Bar ====================
    const docSubbar = document.createElement('div');
    docSubbar.className = 'doc-subbar';
    docSubbar.dir = 'ltr';
    docSubbar.hidden = true;

    this.outlineToggleBtn = document.createElement('button');
    this.outlineToggleBtn.type = 'button';
    this.outlineToggleBtn.className = 'outline-chip-btn';
    this.outlineToggleBtn.dataset.action = 'outline-chip';
    this.outlineToggleBtn.setAttribute('aria-label', s.outline);
    this.outlineToggleBtn.setAttribute('aria-pressed', String(this.persisted.sidebarOpen));
    this.outlineChipLabelEl = document.createElement('span');
    this.outlineChipLabelEl.className = 'outline-chip-label';
    this.outlineChipLabelEl.textContent = s.outlineChipLabel(0);
    this.outlineToggleBtn.innerHTML = ICONS.outlineList;
    this.outlineToggleBtn.appendChild(this.outlineChipLabelEl);
    this.outlineToggleBtn.addEventListener('click', () => {
      triggerHaptic('tap');
      void this.toggleSidebar();
    });

    const subbarEnd = document.createElement('div');
    subbarEnd.className = 'doc-subbar-end';

    const fontPill = document.createElement('div');
    fontPill.className = 'subbar-font-pill';
    fontPill.setAttribute('role', 'group');
    fontPill.setAttribute('aria-label', s.textSizeLabel);

    const fontDownBtn = document.createElement('button');
    fontDownBtn.type = 'button';
    fontDownBtn.className = 'subbar-font-btn';
    fontDownBtn.dataset.action = 'zoom-out';
    fontDownBtn.setAttribute('aria-label', s.zoomOut);
    fontDownBtn.title = s.zoomOut;
    fontDownBtn.textContent = 'A−';
    fontDownBtn.addEventListener('click', () => {
      triggerHaptic('tap');
      this.stepZoom(-0.1);
    });

    this.zoomValueBtn = document.createElement('button');
    this.zoomValueBtn.type = 'button';
    this.zoomValueBtn.className = 'subbar-font-val';
    this.zoomValueBtn.dataset.action = 'zoom-reset';
    this.zoomValueBtn.setAttribute('aria-label', s.zoomReset);
    this.zoomValueBtn.title = s.zoomReset;
    this.zoomValueBtn.textContent = Math.round(this.persisted.zoom * 100) + '%';
    this.zoomValueBtn.addEventListener('click', () => {
      triggerHaptic('tap');
      this.applyZoom(1.0, true);
    });

    const fontUpBtn = document.createElement('button');
    fontUpBtn.type = 'button';
    fontUpBtn.className = 'subbar-font-btn';
    fontUpBtn.dataset.action = 'zoom-in';
    fontUpBtn.setAttribute('aria-label', s.zoomIn);
    fontUpBtn.title = s.zoomIn;
    fontUpBtn.textContent = 'A+';
    fontUpBtn.addEventListener('click', () => {
      triggerHaptic('tap');
      this.stepZoom(0.1);
    });

    fontPill.append(fontDownBtn, this.zoomValueBtn, fontUpBtn);

    const findBtn = document.createElement('button');
    findBtn.type = 'button';
    findBtn.className = 'icon-btn subbar-action-btn';
    findBtn.dataset.action = 'find-open';
    findBtn.title = s.findPlaceholder;
    findBtn.setAttribute('aria-label', s.findPlaceholder);
    findBtn.innerHTML = ICONS.search;
    findBtn.addEventListener('click', () => {
      triggerHaptic('tap');
      this.openFindBar();
    });

    const saveCopyBtn = document.createElement('button');
    saveCopyBtn.type = 'button';
    saveCopyBtn.className = 'pill-btn subbar-save-btn';
    saveCopyBtn.dataset.action = 'save-copy';
    saveCopyBtn.title = s.saveCopyTooltip;
    saveCopyBtn.setAttribute('aria-label', s.saveCopyBtn);
    saveCopyBtn.innerHTML =
      ICONS.save + '<span class="subbar-save-label">' + s.saveCopyBtn + '</span>';
    saveCopyBtn.addEventListener('click', () => {
      triggerHaptic('tap');
      void this.studio.save(true);
    });

    const progressTrack = document.createElement('div');
    progressTrack.className = 'read-progress-track';
    progressTrack.setAttribute('aria-hidden', 'true');
    this.readProgressBarEl = document.createElement('div');
    this.readProgressBarEl.className = 'read-progress-fill';
    progressTrack.appendChild(this.readProgressBarEl);

    subbarEnd.append(fontPill, findBtn, saveCopyBtn);
    docSubbar.append(this.outlineToggleBtn, subbarEnd, progressTrack);

    // Studio Controller
    this.studio = new StudioController(s, {
      getCurrentDoc: () => this.currentDoc,
      getDirectionMode: () => this.directionMode,
      getLibraryDir: () => this.libraryDir,
      onContentEdited: (nextContent) => {
        if (!this.currentDoc) return;
        const changed = nextContent !== this.currentDoc.content;
        if (changed) {
          this.currentDoc = { ...this.currentDoc, content: nextContent };
          this.scheduleDraftSave();
        }

        // Single-pane Edit mode optimization: avoid re-rendering 100KB+ HTML on every keystroke!
        if (this.workspaceMode === 'edit') {
          if (changed) this.previewStale = true;
          return;
        }
        if (!changed && !this.previewStale) return;
        const prevScroll = this.scrollerEl.scrollTop;
        this.renderDocument(true, false, true);
        this.scrollerEl.scrollTop = prevScroll;
      },
      onDocumentSaved: (savedDoc) => {
        this.currentDoc = savedDoc;
        this.clearDraftTimer();
        clearSavedDraft();
        this.recordRecentInMemory(savedDoc);
        this.updateTitleAndHeader();
        void this.refreshLibraryList();
      },
      onTemplateApplied: (content) => {
        this.openScratchDocument(content);
      },
      onDirtyChanged: () => {
        this.updateTitleAndHeader();
      },
      onToast: (msg, tone) => this.showToast(msg, tone),
    });

    // Convert Panel
    this.convertPanel = new ConvertPanel(s, this.persisted.overwriteExisting ?? true, {
      onPickFiles: async () => {
        if (!isTauriRuntime()) return;
        const picked = await pickConvertFilesDialog();
        if (picked.length > 0) this.runBatchConvert(picked, picked.length === 1);
      },
      onPickFolder: async () => {
        if (!isTauriRuntime()) return;
        const folderFiles = await pickConvertFolderDialog();
        if (folderFiles.length > 0) {
          this.runBatchConvert(folderFiles, false);
        } else {
          this.showToast(this.strings.convertNoFilesFound, 'info');
        }
      },
      onCancel: () => {
        if (isTauriRuntime()) void cancelConversion();
      },
      onToggleOverwrite: (overwrite) => {
        this.persisted.overwriteExisting = overwrite;
        if (isTauriRuntime()) void updatePreferences({ overwriteExisting: overwrite });
      },
      onOpenConverted: (mdPath) => {
        this.closeConvertView();
        void this.loadFileFromPath(mdPath);
      },
      onRevealPath: (p) => {
        if (isTauriRuntime()) void revealInExplorer(p);
      },
      onClose: () => this.closeConvertView(),
    });

    // Workspace
    const workspace = document.createElement('main');
    workspace.className = 'reader-workspace';
    workspace.dir = 'ltr';
    workspace.dataset.mode = 'read';
    workspace.hidden = true;

    const sidebar = document.createElement('aside');
    sidebar.className = 'outline-sidebar';
    sidebar.setAttribute('aria-label', s.outline);
    sidebar.dataset.collapsed = String(!this.persisted.sidebarOpen);

    const outlineHeader = document.createElement('div');
    outlineHeader.className = 'outline-header';
    outlineHeader.dir = s.chromeDir;

    const outlineTitle = document.createElement('span');
    outlineTitle.textContent = s.outline;

    const outlineHeadActions = document.createElement('div');
    outlineHeadActions.className = 'outline-head-actions';

    this.outlineResetBtn = document.createElement('button');
    this.outlineResetBtn.type = 'button';
    this.outlineResetBtn.className = 'outline-reset-btn';
    this.outlineResetBtn.textContent = s.clearRecent;
    this.outlineResetBtn.hidden = true;
    this.outlineResetBtn.addEventListener('click', () => this.resetOutlineCopyState());

    const outlineCloseBtn = document.createElement('button');
    outlineCloseBtn.type = 'button';
    outlineCloseBtn.className = 'icon-btn outline-mobile-close';
    outlineCloseBtn.setAttribute('aria-label', s.modalCancel);
    outlineCloseBtn.innerHTML = ICONS.close;
    outlineCloseBtn.addEventListener('click', () => this.closeMobileSidebar());

    outlineHeadActions.append(this.outlineResetBtn, outlineCloseBtn);
    outlineHeader.append(outlineTitle, outlineHeadActions);

    const outlineGuideNote = document.createElement('p');
    outlineGuideNote.className = 'outline-guide-note';
    outlineGuideNote.dir = s.chromeDir;
    outlineGuideNote.textContent = s.outlineGuideNote;

    const outlineEmpty = document.createElement('div');
    outlineEmpty.className = 'outline-empty';
    outlineEmpty.dir = s.chromeDir;
    outlineEmpty.textContent = s.noHeadings;

    const outlineList = document.createElement('ul');
    outlineList.className = 'outline-list';

    sidebar.append(outlineHeader, outlineGuideNote, outlineEmpty, outlineList);

    const sidebarBackdrop = document.createElement('div');
    sidebarBackdrop.className = 'outline-backdrop';
    sidebarBackdrop.hidden = true;
    sidebarBackdrop.addEventListener('click', () => this.closeMobileSidebar());

    const scroller = document.createElement('div');
    scroller.className = 'doc-scroller';
    scroller.tabIndex = 0;

    const article = document.createElement('article');
    article.className = 'markdown-body';
    scroller.appendChild(article);

    workspace.append(sidebar, sidebarBackdrop, this.studio.editorPane, scroller);

    // Home / Empty State
    const emptyState = document.createElement('main');
    emptyState.className = 'empty-state';

    // Find Bar
    const findBar = document.createElement('div');
    findBar.className = 'find-bar';
    findBar.hidden = true;
    findBar.setAttribute('role', 'search');

    const findInput = document.createElement('input');
    findInput.type = 'search';
    findInput.className = 'find-input';
    findInput.placeholder = s.findPlaceholder;
    findInput.setAttribute('aria-label', s.findPlaceholder);

    const findCount = document.createElement('span');
    findCount.className = 'find-count';

    const prevBtn = document.createElement('button');
    prevBtn.type = 'button';
    prevBtn.className = 'icon-btn';
    prevBtn.setAttribute('aria-label', s.findPrevious);
    prevBtn.innerHTML = ICONS.chevronUp;
    prevBtn.addEventListener('click', () => this.stepFind(-1));

    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'icon-btn';
    nextBtn.setAttribute('aria-label', s.findNext);
    nextBtn.innerHTML = ICONS.chevronDown;
    nextBtn.addEventListener('click', () => this.stepFind(1));

    const closeFindBtn = document.createElement('button');
    closeFindBtn.type = 'button';
    closeFindBtn.className = 'icon-btn';
    closeFindBtn.setAttribute('aria-label', s.findClose);
    closeFindBtn.innerHTML = ICONS.close;
    closeFindBtn.addEventListener('click', () => this.closeFindBar());

    findBar.append(findInput, findCount, prevBtn, nextBtn, closeFindBtn);

    // Toast
    const toast = document.createElement('div');
    toast.className = 'toast-banner';
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');

    shell.append(
      toolbar,
      docSubbar,
      emptyState,
      this.convertPanel.el,
      workspace,
      this.studio.toolbar.el,
      findBar,
      toast,
    );
    this.root.appendChild(shell);

    this.shellEl = shell;
    this.docSubbarEl = docSubbar;
    this.docControlsEl = docControls;
    this.workspaceEl = workspace;
    this.sidebarEl = sidebar;
    this.sidebarBackdropEl = sidebarBackdrop;
    this.outlineListEl = outlineList;
    this.outlineEmptyEl = outlineEmpty;
    this.scrollerEl = scroller;
    this.articleEl = article;
    this.emptyStateEl = emptyState;
    this.findBarEl = findBar;
    this.findInputEl = findInput;
    this.findCountEl = findCount;
    this.toastEl = toast;
  }

  private bindDomEvents(): void {
    this.findInputEl.addEventListener('input', () => {
      this.findQuery = this.findInputEl.value;
      this.runFind();
    });
    this.findInputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.stepFind(e.shiftKey ? -1 : 1);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        this.closeFindBar();
      }
    });

    this.scrollerEl.addEventListener(
      'scroll',
      () => {
        if (this.scrollRafPending) return;
        this.scrollRafPending = true;
        window.requestAnimationFrame(() => {
          this.scrollRafPending = false;
          this.updateReadingProgress();
          this.updateActiveOutlineHeading();
          this.scheduleScrollSave();
        });
      },
      { passive: true },
    );

    this.articleEl.addEventListener('click', (e) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;

      const copyBtn = target.closest<HTMLButtonElement>('.copy-code-btn, .code-copy-btn');
      if (copyBtn) {
        const pre = copyBtn.closest('pre');
        const codeText = pre?.querySelector('code')?.textContent ?? '';
        void this.copyCodeToClipboard(copyBtn, codeText);
        return;
      }

      const link = target.closest<HTMLAnchorElement>('a');
      if (link) {
        const href = link.getAttribute('href') || '';
        if (!href) return;
        e.preventDefault();
        if (href.startsWith('#')) {
          this.scrollToElementId(safeDecodeUri(href.slice(1)));
        } else if (/^(https?:|mailto:)/i.test(href)) {
          if (isTauriRuntime()) void openExternalUrl(href);
        } else if (this.currentDoc && /\.(md|markdown|mdown|txt)(#.*)?$/i.test(href)) {
          const [rel, hash] = href.split('#');
          void this.openRelativeMarkdown(rel, hash || '');
        }
      }
    });

    this.articleEl.addEventListener('change', (e) => {
      const cb = (e.target as HTMLElement | null)?.closest<HTMLInputElement>(
        '.task-list-item-checkbox',
      );
      if (!cb) return;
      const all = Array.from(
        this.articleEl.querySelectorAll<HTMLInputElement>('.task-list-item-checkbox'),
      );
      const ordinal = all.indexOf(cb);
      if (ordinal >= 0) {
        this.studio.togglePreviewCheckbox(ordinal, cb.checked);
      }
    });
  }

  private bindGlobalEvents(): void {
    if (this.globalEventsBound) return;
    this.globalEventsBound = true;

    this.darkMedia?.addEventListener('change', () => {
      if (this.persisted.theme === 'auto') {
        void this.applyTheme('auto', false);
      }
    });

    onNativeInsets((insets) => {
      this.applyNativeInsets(insets);
    });

    onNativeIncomingFiles(({ paths, action }) => {
      void this.handleIncomingPaths(paths, action);
    });

    onNativeIncomingText(({ text }) => {
      this.openScratchDocument(text);
    });

    onNativeCancelConversion(() => {
      if (isTauriRuntime()) void cancelConversion();
    });

    registerAndroidBackHandler(() => this.handleAndroidBack());

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        this.flushScrollSave();
        this.flushDraftSave();
      }
    });
    window.addEventListener('pagehide', () => {
      this.flushScrollSave();
      this.flushDraftSave();
    });

    window.addEventListener('keydown', (e) => {
      const ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (this.currentDoc) void this.studio.save(e.shiftKey);
      } else if (ctrl && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        if (this.currentDoc) this.openFindBar();
      } else if (e.key === 'Escape' && !this.findBarEl.hidden) {
        e.preventDefault();
        this.closeFindBar();
      }
    });

    if (isTauriRuntime()) {
      void onConvertProgress((evt) => {
        this.conversionActive = true;
        this.setConvertLiveBadge(evt.current, evt.total);
        this.convertPanel.onProgress(evt);
        updateConversionNotification(evt.current, evt.total, evt.file);
      });

      void onConvertItem((evt) => {
        this.convertPanel.onItem(evt);
        if (
          this.autoOpenSingleConvert &&
          !this.pendingAutoOpenTarget &&
          (evt.status === 'ok' || evt.status === 'exists') &&
          evt.target
        ) {
          this.pendingAutoOpenTarget = evt.target;
        }
      });

      void onConvertDone((evt) => {
        this.conversionActive = false;
        this.conversionBadgeText = null;
        this.convertPanel.onDone(evt);
        stopConversionNotification();
        clearConvertInboxNative();
        void this.refreshLibraryList();

        const autoTarget = this.autoOpenSingleConvert ? this.pendingAutoOpenTarget : null;
        this.autoOpenSingleConvert = false;
        this.pendingAutoOpenTarget = null;

        if (evt.cancelled) {
          this.showToast(this.strings.convertCancelledNotice, 'info');
        } else if (autoTarget) {
          this.closeConvertView();
          void this.loadFileFromPath(autoTarget);
        } else {
          this.showToast(
            this.strings.convertDoneNotice(evt.ok, evt.exists, evt.skip, evt.err),
            evt.err > 0 ? 'error' : 'info',
          );
        }
      });
    }
  }

  private scheduleDraftSave(): void {
    if (!this.currentDoc) return;
    if (this.draftSaveTimer !== null) window.clearTimeout(this.draftSaveTimer);
    this.draftSaveTimer = window.setTimeout(() => {
      this.draftSaveTimer = null;
      this.flushDraftSave();
    }, 700);
  }

  private clearDraftTimer(): void {
    if (this.draftSaveTimer !== null) {
      window.clearTimeout(this.draftSaveTimer);
      this.draftSaveTimer = null;
    }
  }

  private syncEditorToCurrentDoc(): void {
    if (!this.currentDoc || !this.studio) return;
    const ta = this.studio.editorPane.querySelector<HTMLTextAreaElement>('.editor-textarea');
    if (ta && ta.value !== this.currentDoc.content) {
      this.currentDoc = { ...this.currentDoc, content: ta.value };
      this.previewStale = true;
    }
  }

  public flushDraftSave(): void {
    this.clearDraftTimer();
    this.syncEditorToCurrentDoc();
    if (this.currentDoc && this.studio?.isDirty()) {
      writeSavedDraft(this.currentDoc);
    }
  }

  private handleAndroidBack(): boolean {
    if (hasOpenModalSheet()) {
      return closeTopModalSheet();
    }
    if (!this.findBarEl.hidden) {
      this.closeFindBar();
      return true;
    }
    if (this.isCompactViewport() && this.sidebarEl.dataset.collapsed === 'false') {
      this.closeMobileSidebar();
      return true;
    }
    if (this.convertOpen) {
      this.closeConvertView();
      return true;
    }
    if (this.currentDoc && !this.homeOpen && this.workspaceMode !== 'read') {
      this.setWorkspaceMode('read');
      return true;
    }
    if (this.currentDoc && !this.homeOpen) {
      this.goHome();
      return true;
    }
    this.flushScrollSave();
    this.flushDraftSave();
    return false;
  }

  public async handleExitApp(): Promise<void> {
    this.flushScrollSave();
    this.flushDraftSave();
    if (!(await this.confirmDiscardIfDirty())) return;
    exitAppNative();
  }

  private async handleIncomingPaths(paths: string[], action?: string): Promise<void> {
    const mdPaths: string[] = [];
    const convPaths: string[] = [];
    for (const p of paths) {
      if (/\.(md|markdown|mdown|txt)$/i.test(p)) {
        mdPaths.push(p);
      } else if (/\.(pdf|epub)$/i.test(p)) {
        convPaths.push(p);
      }
    }

    if (mdPaths.length > 0) {
      if (await this.confirmDiscardIfDirty()) {
        this.closeConvertView();
        void this.loadFileFromPath(mdPaths[0]);
      }
    }
    if (convPaths.length > 0) {
      const singleIdle = convPaths.length === 1 && !this.conversionActive && mdPaths.length === 0;
      // When user taps a PDF/EPUB via Open-With (ACTION_VIEW), reuse an already-converted
      // library copy if present so it opens instantaneously and resumes their reading position!
      const overwriteOverride = action === 'android.intent.action.VIEW' ? false : undefined;
      this.runBatchConvert(convPaths, singleIdle, overwriteOverride);
    } else if (mdPaths.length === 0) {
      this.showToast(this.strings.unsupportedFileError, 'error');
    }
  }

  private openOptionsSheet(): void {
    const hasDoc = Boolean(this.currentDoc && !this.homeOpen && !this.convertOpen);
    showMobileDocOptionsSheet({
      strings: this.strings,
      docTitle: this.currentDoc ? this.currentDoc.fileName : APP_NAME,
      directionMode: this.directionMode,
      themeMode: this.persisted.theme,
      uiLang: this.uiLang,
      zoom: this.persisted.zoom,
      hasDocument: hasDoc,
      onDirectionChange: (mode) => void this.setDirectionMode(mode),
      onThemeChange: (mode) => void this.applyTheme(mode, true),
      onLangChange: (lang) => this.setUiLanguage(lang),
      onZoomChange: (zoom) => this.applyZoom(zoom, true),
      onFind: () => this.openFindBar(),
      onSaveAs: () => void this.studio.save(true),
      onExportHtml: () => void this.studio.exportHtml(),
      onShare: () => void this.shareCurrentDocument(),
      onPrint: () => {
        if (this.workspaceMode !== 'read') this.setWorkspaceMode('read');
        printDocumentNative(this.currentDoc ? this.currentDoc.fileName : APP_NAME);
      },
      onTemplates: () => this.studio.openTemplatesModal(),
      onOpenConvert: () => this.openConvertView(),
      onExit: () => void this.handleExitApp(),
    });
  }

  private async shareCurrentDocument(): Promise<void> {
    if (!this.currentDoc) return;
    const localPath = await this.studio.ensureSavedLocalPath();
    if (!localPath) {
      this.showToast(this.strings.saveFailedError, 'error');
      return;
    }
    const mime = /\.txt$/i.test(localPath) ? 'text/plain' : 'text/markdown';
    const ok = shareFileNative(localPath, mime);
    if (ok) {
      this.showToast(this.strings.sharedNotice, 'info');
    }
  }

  private async refreshLibraryList(): Promise<void> {
    if (!isTauriRuntime()) return;
    try {
      this.libraryDocs = await listLibraryDocuments();
      if (this.homeOpen && !this.convertOpen) {
        this.renderHomeContent();
      }
    } catch {
      // Ignore refresh errors
    }
  }

  private async confirmDiscardIfDirty(): Promise<boolean> {
    if (!this.studio.isDirty()) return true;
    const ok = await showConfirmBottomSheet({
      title: this.strings.unsavedTitle,
      message: this.strings.unsavedPrompt,
      confirmLabel: this.strings.discardBtn,
      cancelLabel: this.strings.modalCancel,
      destructive: true,
      dir: this.strings.chromeDir,
    });
    if (ok) {
      this.clearDraftTimer();
      clearSavedDraft();
    }
    return ok;
  }

  private async handleOpenDialog(): Promise<void> {
    if (!isTauriRuntime()) return;
    const picked = await pickMarkdownFileDialog();
    if (!picked) return;
    await this.handleIncomingPaths([picked]);
  }

  private async startNewDocument(): Promise<void> {
    if (!(await this.confirmDiscardIfDirty())) return;
    this.openScratchDocument('');
  }

  private openScratchDocument(content: string): void {
    this.closeConvertView();
    this.homeOpen = false;
    this.currentDoc = {
      path: '',
      fileName: this.strings.untitledName,
      dirPath: this.libraryDir,
      content,
    };
    this.directionMode = 'auto';
    this.studio.setDirty(content.length > 0);
    this.renderOpenedDocument(this.currentDoc, { skipScrollRestore: true });
    this.setWorkspaceMode('edit');
  }

  private restoreDraftSnapshot(): void {
    const draft = readSavedDraft();
    if (!draft) {
      this.renderHomeContent();
      return;
    }
    this.closeConvertView();
    this.homeOpen = false;
    this.currentDoc = {
      path: draft.path,
      fileName: draft.fileName,
      dirPath: this.libraryDir,
      content: draft.content,
    };
    this.directionMode = 'auto';
    this.studio.setDirty(true);
    this.renderOpenedDocument(this.currentDoc, { skipScrollRestore: true });
    this.setWorkspaceMode('edit');
  }

  public goHome(): void {
    this.flushScrollSave();
    this.flushDraftSave();
    this.closeMobileSidebar();
    this.renderEmptyState(Boolean(this.currentDoc));
    void this.refreshLibraryList();
  }

  public resumeCurrentDocument(): void {
    if (!this.currentDoc) return;
    this.homeOpen = false;
    this.convertOpen = false;
    this.convertPanel.el.hidden = true;
    this.emptyStateEl.hidden = true;
    this.workspaceEl.hidden = false;
    this.docControlsEl.hidden = false;
    this.studio.setVisible(this.workspaceMode);
    if (this.previewStale && this.workspaceMode !== 'edit') {
      this.renderDocument(true, false, true);
    }
    this.updateTitleAndHeader();
    this.syncShellViewState();
    this.restoreSavedScroll(this.currentDoc, false);
  }

  public openConvertView(): void {
    this.flushScrollSave();
    this.flushDraftSave();
    this.closeMobileSidebar();
    this.convertOpen = true;
    this.emptyStateEl.hidden = true;
    this.workspaceEl.hidden = true;
    this.studio.toolbar.el.hidden = true;
    this.docControlsEl.hidden = true;
    this.convertPanel.el.hidden = false;
    this.closeFindBar();
    this.filenameEl.textContent = this.strings.convertTitle;
    this.syncShellViewState();
  }

  public closeConvertView(): void {
    if (!this.convertOpen) return;
    this.convertOpen = false;
    this.convertPanel.el.hidden = true;
    if (this.currentDoc && !this.homeOpen) {
      this.resumeCurrentDocument();
    } else {
      this.renderEmptyState(Boolean(this.currentDoc));
    }
  }

  private setConvertLiveBadge(current: number, total: number): void {
    this.conversionBadgeText = current + '/' + Math.max(1, total);
  }

  private runBatchConvert(
    paths: string[],
    autoOpenSingle = false,
    overwriteOverride?: boolean,
  ): void {
    if (!isTauriRuntime() || paths.length === 0) return;
    const overwrite = overwriteOverride !== undefined ? overwriteOverride : this.convertPanel.getOverwrite();
    if (!this.conversionActive) {
      this.autoOpenSingleConvert = autoOpenSingle;
      this.pendingAutoOpenTarget = null;
      this.convertPanel.setBusy(true);
      startConversionNotification(paths.length);
    }
    this.openConvertView();

    void startConversion(paths, overwrite, true)
      .then((res) => {
        if (res.wasAlreadyRunning) {
          if (res.added > 0) {
            this.showToast(
              this.strings.convertQueuedAdded(res.added, res.totalInRun),
              'info',
            );
          } else if (res.duplicates > 0) {
            this.showToast(this.strings.convertAlreadyQueued, 'info');
          }
        } else if (res.added === 0) {
          this.convertPanel.setBusy(false);
          stopConversionNotification();
          clearConvertInboxNative();
          this.showToast(this.strings.convertNoFilesFound, 'info');
        }
      })
      .catch(() => {
        this.convertPanel.setBusy(false);
        stopConversionNotification();
        clearConvertInboxNative();
        this.showToast(this.strings.readFileError, 'error');
      });
  }

  public setWorkspaceMode(mode: WorkspaceMode): void {
    if (this.workspaceMode === 'read' && mode !== 'read') {
      this.flushScrollSave();
    }
    this.workspaceMode = mode;
    this.workspaceEl.dataset.mode = mode;
    this.modeReadBtn.setAttribute('aria-pressed', String(mode === 'read'));
    this.modeSplitBtn.setAttribute('aria-pressed', String(mode === 'split'));
    this.modeEditBtn.setAttribute('aria-pressed', String(mode === 'edit'));
    this.studio.setVisible(mode);

    // Flush deferred preview render (including any debounced keystrokes) when leaving Edit mode
    if (mode !== 'edit' && this.currentDoc) {
      this.syncEditorToCurrentDoc();
      if (this.previewStale) {
        this.renderDocument(true, false, true);
      }
    }

    this.syncInteractiveCheckboxes();
    this.syncShellViewState();
  }

  private syncInteractiveCheckboxes(): void {
    const boxes = this.articleEl.querySelectorAll<HTMLInputElement>('.task-list-item-checkbox');
    for (const box of boxes) {
      box.disabled = false;
    }
  }

  private async loadFileFromPath(path: string): Promise<void> {
    if (!isTauriRuntime()) return;
    try {
      this.flushScrollSave();
      const doc = await openMarkdownFile(path);
      this.recordRecentInMemory(doc);
      this.studio.setDirty(false);
      this.clearDraftTimer();
      clearSavedDraft();
      this.renderOpenedDocument(doc);
    } catch {
      this.showToast(this.strings.readFileError, 'error');
    }
  }

  private recordRecentInMemory(doc: OpenedDocument): void {
    if (!doc.path) return;
    const key = normalizeKey(doc.path);
    this.persisted.recentFiles = [
      { path: doc.path, name: doc.fileName },
      ...this.persisted.recentFiles.filter((e) => normalizeKey(e.path) !== key),
    ].slice(0, 10);
  }

  private async openRelativeMarkdown(relativePath: string, hash: string): Promise<void> {
    if (!this.currentDoc || !this.currentDoc.path || !isTauriRuntime()) return;
    if (!(await this.confirmDiscardIfDirty())) return;
    try {
      const doc = await resolveAndOpenRelative(this.currentDoc.path, relativePath);
      this.recordRecentInMemory(doc);
      this.studio.setDirty(false);
      this.renderOpenedDocument(doc);
      if (hash) {
        this.scrollToElementId(safeDecodeUri(hash));
      }
    } catch {
      this.showToast(this.strings.readFileError, 'error');
    }
  }

  private renderEmptyState(keepDoc = false): void {
    if (!keepDoc) this.currentDoc = null;
    this.homeOpen = true;
    this.convertOpen = false;
    this.convertPanel.el.hidden = true;
    this.workspaceEl.hidden = true;
    this.studio.toolbar.el.hidden = true;
    this.emptyStateEl.hidden = false;
    this.docControlsEl.hidden = true;
    this.filenameEl.textContent = APP_NAME;
    this.closeFindBar();
    this.syncShellViewState();
    void setWindowTitle(APP_NAME);
    this.renderHomeContent();
  }

  private renderHomeContent(): void {
    renderMobileHomeView(this.emptyStateEl, {
      strings: this.strings,
      currentDoc: this.currentDoc,
      savedDraft: this.currentDoc ? null : readSavedDraft(),
      recentFiles: this.persisted.recentFiles,
      libraryDocs: this.libraryDocs,
      conversionBadgeText: this.conversionBadgeText,
      onResumeDoc: () => this.resumeCurrentDocument(),
      onRestoreDraft: () => this.restoreDraftSnapshot(),
      onDiscardDraft: () => {
        clearSavedDraft();
        this.renderHomeContent();
      },
      onOpenFile: () => void this.handleOpenDialog(),
      onNewNote: () => void this.startNewDocument(),
      onOpenTemplates: () => this.studio.openTemplatesModal(),
      onOpenConvert: () => this.openConvertView(),
      onOpenPath: async (path) => {
        if (await this.confirmDiscardIfDirty()) await this.loadFileFromPath(path);
      },
      onShareLibraryDoc: (path) => {
        const ok = shareFileNative(path, /\.txt$/i.test(path) ? 'text/plain' : 'text/markdown');
        if (ok) this.showToast(this.strings.sharedNotice, 'info');
      },
      onRemoveRecent: async (path) => {
        if (isTauriRuntime()) {
          this.persisted = await removeRecentFile(path);
        } else {
          this.persisted.recentFiles = this.persisted.recentFiles.filter((r) => r.path !== path);
        }
        this.renderHomeContent();
      },
      onClearRecent: async () => {
        if (isTauriRuntime()) {
          this.persisted = await clearRecentFiles();
        } else {
          this.persisted.recentFiles = [];
        }
        this.renderHomeContent();
      },
      onDeleteLibraryDoc: async (path, name) => {
        const ok = await showConfirmBottomSheet({
          title: this.strings.deleteDocBtn,
          message: this.strings.deleteConfirm + '\n' + name,
          confirmLabel: this.strings.deleteDocBtn,
          cancelLabel: this.strings.modalCancel,
          destructive: true,
          dir: this.strings.chromeDir,
        });
        if (!ok) return;
        if (isTauriRuntime()) {
          try {
            this.persisted = await deleteLibraryDocument(path);
            if (this.currentDoc && normalizeKey(this.currentDoc.path) === normalizeKey(path)) {
              this.currentDoc = null;
            }
            await this.refreshLibraryList();
          } catch {
            this.showToast(this.strings.saveFailedError, 'error');
          }
        }
      },
    });
  }

  public renderOpenedDocument(
    doc: OpenedDocument,
    opts?: { skipScrollRestore?: boolean },
  ): void {
    this.currentDoc = doc;
    this.homeOpen = false;
    this.convertOpen = false;
    this.convertPanel.el.hidden = true;
    const savedDir = doc.path
      ? this.persisted.perFileDirection[normalizeKey(doc.path)]
      : undefined;
    this.directionMode = savedDir === 'ltr' || savedDir === 'rtl' ? savedDir : 'auto';
    this.renderDocument(false, Boolean(opts?.skipScrollRestore));
  }

  private updateTitleAndHeader(): void {
    if (!this.currentDoc) return;
    const mark = this.studio.isDirty() ? '• ' : '';
    const title = mark + this.currentDoc.fileName;
    this.filenameEl.textContent = title;
    void setWindowTitle(title + ' — ' + APP_NAME);
  }

  private renderDocument(
    preserveScroll: boolean,
    skipScrollRestore = false,
    fromEditor = false,
  ): void {
    if (!this.currentDoc) return;
    this.previewStale = false;

    const docChanged = this.lastRenderedDocPath !== this.currentDoc.path;
    if (docChanged) {
      this.copiedHeadingIds.clear();
      this.lastCopiedHeadingId = null;
      this.lastRenderedDocPath = this.currentDoc.path;
    }

    const prevScroll = preserveScroll ? this.scrollerEl.scrollTop : 0;
    const rendered = renderMarkdown(this.currentDoc.content, {
      directionOverride: this.directionMode,
      documentDir: this.currentDoc.dirPath,
      convertAssetUrl: assetUrlForPath,
      copyLabel: this.strings.copyCode,
      imageFailedLabel: this.strings.imageUnavailable,
    });

    const effectiveDir = rendered.effectiveDirection;

    this.articleEl.innerHTML = rendered.html;
    for (const broken of Array.from(
      this.articleEl.querySelectorAll('img[data-img-broken="true"]'),
    )) {
      this.replaceBrokenImage(broken as HTMLImageElement);
    }
    this.enhanceMobileTables();
    this.scrollerEl.dir = effectiveDir;
    this.articleEl.dir = effectiveDir;
    this.articleEl.lang = effectiveDir === 'rtl' ? 'fa' : 'en';
    this.currentHeadings = rendered.headings;

    const editorDir: 'ltr' | 'rtl' | 'auto' =
      this.directionMode === 'auto' ? 'auto' : effectiveDir;
    if (!fromEditor) {
      this.studio.setContent(this.currentDoc.content, editorDir);
    } else {
      this.studio.setDirection(editorDir);
    }

    this.emptyStateEl.hidden = true;
    this.workspaceEl.hidden = false;
    this.docControlsEl.hidden = false;
    this.studio.setVisible(this.workspaceMode);
    this.updateTitleAndHeader();
    this.syncShellViewState();
    this.syncInteractiveCheckboxes();
    this.renderOutline();

    if (preserveScroll) {
      this.scrollerEl.scrollTop = prevScroll;
    } else if (!skipScrollRestore) {
      this.restoreSavedScroll(this.currentDoc, docChanged);
    } else {
      this.scrollerEl.scrollTop = 0;
    }

    this.updateReadingProgress();
    this.updateActiveOutlineHeading();
    if (!this.findBarEl.hidden && this.findQuery) {
      this.runFind();
    }
  }

  private lookupSavedScroll(doc: OpenedDocument): number {
    const mem = this.persisted.perFileScroll || {};
    const local = readLocalScrollMap();
    const candidates: string[] = [];
    if (doc.path) {
      candidates.push(doc.path);
      candidates.push(normalizeKey(doc.path));
    }
    if (doc.fileName) candidates.push(fileNameScrollKey(doc.fileName));

    for (const key of candidates) {
      const v1 = mem[key];
      if (typeof v1 === 'number' && Number.isFinite(v1) && v1 > 4) return v1;
      const v2 = local[key];
      if (typeof v2 === 'number' && Number.isFinite(v2) && v2 > 4) return v2;
    }
    return 0;
  }

  private restoreSavedScroll(doc: OpenedDocument, announce: boolean): void {
    const targetPos = this.lookupSavedScroll(doc);
    this.scrollerEl.scrollTop = targetPos;
    if (targetPos > 4) {
      const applyTarget = (): void => {
        if (!this.currentDoc || this.currentDoc.path !== doc.path) return;
        this.scrollerEl.scrollTop = targetPos;
        this.updateReadingProgress();
        this.updateActiveOutlineHeading();
      };
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(applyTarget);
      });
      window.setTimeout(applyTarget, 90);
      if (announce && targetPos > 140) {
        this.showToast(this.strings.resumedPositionNotice, 'info');
      }
    }
  }

  private replaceBrokenImage(img: HTMLImageElement): void {
    if (img.dataset.replaced === 'true') return;
    img.dataset.replaced = 'true';
    const card = document.createElement('div');
    card.className = 'img-broken-card';
    card.setAttribute('role', 'img');
    const alt = img.getAttribute('alt')?.trim();
    const label = img.getAttribute('data-fallback-label') || this.strings.imageUnavailable;
    card.setAttribute('aria-label', alt ? alt + ' — ' + label : label);
    card.textContent = alt ? alt + ' — ' + label : label;
    img.replaceWith(card);
  }

  private enhanceMobileTables(): void {
    const tables = this.articleEl.querySelectorAll<HTMLTableElement>('table');
    for (const tbl of tables) {
      const firstRow = tbl.querySelector('tr');
      const colCount = firstRow ? firstRow.children.length : 1;
      tbl.dataset.cols = String(colCount);
      tbl.dataset.wide = String(colCount >= 4);

      const cells = tbl.querySelectorAll<HTMLTableCellElement>('th, td');
      for (const cell of cells) {
        if (cell.childElementCount === 0 && cell.textContent) {
          const cleaned = cell.textContent.replace(/\.{6,}/g, ' … ');
          if (cleaned !== cell.textContent) {
            cell.textContent = cleaned;
          }
        }
      }

      const parent = tbl.parentElement;
      if (parent && parent.classList.contains('table-scroll')) {
        parent.classList.add('table-scroll-wrap');
        parent.dataset.wide = String(colCount >= 4);
      } else if (!parent || !parent.classList.contains('table-scroll-wrap')) {
        const wrap = document.createElement('div');
        wrap.className = 'table-scroll table-scroll-wrap';
        wrap.dataset.wide = String(colCount >= 4);
        tbl.parentNode?.insertBefore(wrap, tbl);
        wrap.appendChild(tbl);
      }
    }
  }

  private resetOutlineCopyState(): void {
    this.copiedHeadingIds.clear();
    this.lastCopiedHeadingId = null;
    this.renderOutline();
  }

  private renderOutline(): void {
    this.outlineListEl.innerHTML = '';
    const count = this.currentHeadings.length;
    this.outlineChipLabelEl.textContent = this.strings.outlineChipLabel(count);
    this.outlineToggleBtn.dataset.hasHeadings = String(count > 0);

    const hasHeadings = count > 0;
    this.outlineEmptyEl.hidden = hasHeadings;
    this.outlineListEl.hidden = !hasHeadings;
    this.outlineResetBtn.hidden = this.copiedHeadingIds.size === 0;
    if (!hasHeadings) return;

    for (const h of this.currentHeadings) {
      const li = document.createElement('li');
      li.className = 'outline-item';
      li.dir = 'ltr';
      li.dataset.level = String(h.level);
      li.dataset.headingId = h.id;
      li.dataset.copied = String(this.copiedHeadingIds.has(h.id));
      li.dataset.lastCopied = String(this.lastCopiedHeadingId === h.id);

      const jumpBtn = document.createElement('button');
      jumpBtn.type = 'button';
      jumpBtn.className = 'outline-item-btn';
      jumpBtn.dataset.headingId = h.id;
      jumpBtn.dataset.level = String(h.level);
      jumpBtn.dir = h.dir;
      jumpBtn.textContent = h.text;
      jumpBtn.addEventListener('click', () => {
        triggerHaptic('tap');
        this.closeMobileSidebar();
        if (this.workspaceMode !== 'edit') {
          this.scrollToElementId(h.id);
        }
        if (this.workspaceMode !== 'read') {
          this.studio.jumpToSectionMarkdown(h.sectionMarkdown, h.text);
        }
      });

      const charCount = h.sectionMarkdown.length;
      const formattedCount = charCount.toLocaleString(
        this.strings.locale === 'fa' ? 'fa-IR' : 'en-US',
      );
      const countSpan = document.createElement('span');
      countSpan.className = 'outline-char-count';
      countSpan.dataset.charCount = String(charCount);
      countSpan.textContent = formattedCount;

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'outline-copy-btn';
      copyBtn.setAttribute('aria-label', this.strings.copySection(h.text));
      copyBtn.innerHTML = ICONS.copy;
      copyBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        void this.copyOutlineSection(h, li);
      });

      li.append(jumpBtn, countSpan, copyBtn);
      this.outlineListEl.appendChild(li);
    }
  }

  private updateActiveOutlineHeading(): void {
    if (this.currentHeadings.length === 0) return;
    const scrollerRect = this.scrollerEl.getBoundingClientRect();
    let activeId = this.currentHeadings[0].id;
    for (const h of this.currentHeadings) {
      const el = document.getElementById(h.id);
      if (!el) continue;
      if (el.getBoundingClientRect().top - scrollerRect.top <= 96) {
        activeId = h.id;
      } else {
        break;
      }
    }
    if (this.activeOutlineId === activeId) return;
    this.activeOutlineId = activeId;
    const items = this.outlineListEl.querySelectorAll<HTMLLIElement>('.outline-item');
    for (const item of items) {
      item.dataset.active = String(item.dataset.headingId === activeId);
    }
  }

  private scheduleScrollSave(): void {
    if (!this.currentDoc) return;
    if (this.scrollSaveTimer !== null) window.clearTimeout(this.scrollSaveTimer);
    this.scrollSaveTimer = window.setTimeout(() => {
      this.scrollSaveTimer = null;
      this.flushScrollSave();
    }, 350);
  }

  public flushScrollSave(): void {
    if (this.scrollSaveTimer !== null) {
      window.clearTimeout(this.scrollSaveTimer);
      this.scrollSaveTimer = null;
    }
    if (!this.currentDoc || this.homeOpen || this.convertOpen) return;
    const pos = Math.round(this.scrollerEl.scrollTop);
    const keys: string[] = [];
    this.persisted.perFileScroll = this.persisted.perFileScroll || {};

    if (this.currentDoc.path) {
      const pk = normalizeKey(this.currentDoc.path);
      keys.push(pk);
      this.persisted.perFileScroll[pk] = pos;
    }
    if (this.currentDoc.fileName) {
      const nk = fileNameScrollKey(this.currentDoc.fileName);
      keys.push(nk);
      this.persisted.perFileScroll[nk] = pos;
    }
    writeLocalScrollEntry(keys, pos);

    if (isTauriRuntime() && this.currentDoc.path) {
      void setFileScroll(this.currentDoc.path, pos);
    }
  }

  private scrollToElementId(id: string): void {
    const el = document.getElementById(id);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  private async setDirectionMode(mode: DirectionMode): Promise<void> {
    this.directionMode = mode;
    if (this.currentDoc && this.currentDoc.path) {
      if (mode === 'auto') {
        delete this.persisted.perFileDirection[normalizeKey(this.currentDoc.path)];
      } else {
        this.persisted.perFileDirection[normalizeKey(this.currentDoc.path)] = mode;
      }
      if (isTauriRuntime()) {
        this.persisted = await setFileDirection(this.currentDoc.path, mode);
      }
    }
    this.renderDocument(true);
  }

  private async toggleSidebar(): Promise<void> {
    const nextOpen = this.sidebarEl.dataset.collapsed === 'true';
    // Ensure outline headings are fresh if user edited headings in fast Edit mode
    if (nextOpen && this.currentDoc) {
      this.syncEditorToCurrentDoc();
      if (this.previewStale) {
        this.renderDocument(true, false, true);
      }
    }
    this.sidebarEl.dataset.collapsed = String(!nextOpen);
    this.outlineToggleBtn.setAttribute('aria-pressed', String(nextOpen));
    this.sidebarBackdropEl.hidden = !(nextOpen && this.isCompactViewport());
    this.persisted.sidebarOpen = nextOpen;
    if (isTauriRuntime() && !this.isCompactViewport()) {
      this.persisted = await updatePreferences({ sidebarOpen: nextOpen });
    }
  }

  private closeMobileSidebar(): void {
    if (!this.isCompactViewport()) return;
    this.sidebarEl.dataset.collapsed = 'true';
    this.outlineToggleBtn.setAttribute('aria-pressed', 'false');
    this.sidebarBackdropEl.hidden = true;
  }

  private async applyTheme(mode: 'auto' | 'light' | 'dark', persist: boolean): Promise<void> {
    this.persisted.theme = mode;
    const isDark =
      mode === 'dark' || (mode === 'auto' && Boolean(this.darkMedia && this.darkMedia.matches));
    document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
    await setWindowAppearance(isDark);
    if (persist && isTauriRuntime()) {
      this.persisted = await updatePreferences({ theme: mode });
    }
  }

  private stepZoom(delta: number): void {
    this.applyZoom(this.persisted.zoom + delta, true);
  }

  private applyZoom(zoom: number, persist: boolean): void {
    const clamped = Math.min(2.0, Math.max(0.75, Math.round(zoom * 100) / 100));
    this.persisted.zoom = clamped;
    document.documentElement.style.setProperty('--zoom', String(clamped));
    if (this.zoomValueBtn) {
      this.zoomValueBtn.textContent = Math.round(clamped * 100) + '%';
    }
    if (persist && isTauriRuntime()) {
      void updatePreferences({ zoom: clamped });
    }
  }

  private updateReadingProgress(): void {
    if (!this.scrollerEl || !this.docSubbarEl || !this.readProgressBarEl) return;
    const top = this.scrollerEl.scrollTop;
    const maxScroll = Math.max(0, this.scrollerEl.scrollHeight - this.scrollerEl.clientHeight);
    this.docSubbarEl.dataset.elevated = String(top > 8);
    const pct = maxScroll > 4 ? Math.min(100, Math.max(0, (top / maxScroll) * 100)) : 0;
    this.readProgressBarEl.style.width = pct.toFixed(1) + '%';
  }

  private openFindBar(): void {
    if (this.currentDoc) {
      this.syncEditorToCurrentDoc();
      if (this.previewStale) {
        this.renderDocument(true, false, true);
      }
    }
    this.findBarEl.hidden = false;
    this.findInputEl.focus();
    this.findInputEl.select();
    if (this.findQuery) this.runFind();
  }

  private closeFindBar(): void {
    this.findBarEl.hidden = true;
    this.findCtrl.clear();
    this.findCountEl.textContent = '';
  }

  private runFind(): void {
    const res = this.findCtrl.search(this.articleEl, this.findQuery);
    this.findCountEl.textContent = formatFindStatus(this.strings, this.findQuery, res);
  }

  private stepFind(delta: 1 | -1): void {
    const res = this.findCtrl.step(delta);
    this.findCountEl.textContent = formatFindStatus(this.strings, this.findQuery, res);
  }

  private async writeClipboardText(text: string): Promise<boolean> {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // Fallback below
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }

  private async copyOutlineSection(h: HeadingItem, li: HTMLLIElement): Promise<void> {
    const ok = await this.writeClipboardText(h.sectionMarkdown);
    if (!ok) return;
    this.copiedHeadingIds.add(h.id);
    this.lastCopiedHeadingId = h.id;
    const allItems = this.outlineListEl.querySelectorAll<HTMLLIElement>('.outline-item');
    for (const item of allItems) {
      item.dataset.lastCopied = String(item === li);
    }
    li.dataset.copied = 'true';
    this.outlineResetBtn.hidden = false;
    triggerHaptic('confirm');
    this.showToast(this.strings.sectionCopied, 'info');
  }

  private async copyCodeToClipboard(btn: HTMLButtonElement, code: string): Promise<void> {
    const ok = await this.writeClipboardText(code);
    if (!ok) return;
    const orig = btn.textContent;
    btn.textContent = this.strings.copiedCode;
    btn.dataset.copied = 'true';
    triggerHaptic('confirm');
    window.setTimeout(() => {
      btn.textContent = orig;
      btn.dataset.copied = 'false';
    }, 1500);
  }

  private showToast(message: string, tone: 'info' | 'error' = 'info'): void {
    this.toastEl.textContent = message;
    this.toastEl.dataset.tone = tone;
    this.toastEl.dataset.visible = 'true';
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.dataset.visible = 'false';
      this.toastTimer = null;
    }, 2400);
  }
}
