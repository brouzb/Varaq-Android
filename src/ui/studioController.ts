import { buildStandaloneHtml } from '../editor/htmlExport';
import {
  applyBlockInsert,
  applyCheckboxToggleByIndex,
  applyCodeBlock,
  applyEditOpToString,
  applyInline,
  applyLinePrefix,
  getLinkTarget,
  handleEnterKey,
  handleTabKey,
  inspectFormatState,
  type EditOp,
  type InlineFormatKind,
  type LinePrefixKind,
} from '../editor/ops';
import type { UiStrings } from '../i18n/strings';
import type { DirectionMode } from '../markdown/bidi';
import {
  exportDocumentViaSaf,
  exportHtmlFile,
  isAndroidNative,
  isTauriRuntime,
  pickImageFileDialog,
  resolveEditorImagePath,
  saveMarkdownFile,
  saveMarkdownToLibrary,
  triggerHaptic,
  type OpenedDocument,
} from './bridge';
import {
  showLinkModal,
  showMarkdownGuideModal,
  showSaveDocumentSheet,
  showTableBuilderModal,
  showTemplatesModal,
} from './modals';
import { StudioToolbar } from './studioToolbar';

export type WorkspaceMode = 'read' | 'split' | 'edit';

export interface StudioControllerHost {
  getCurrentDoc: () => OpenedDocument | null;
  getDirectionMode: () => DirectionMode;
  getLibraryDir: () => string;
  onContentEdited: (nextContent: string) => void;
  onDocumentSaved: (savedDoc: OpenedDocument) => void;
  onTemplateApplied: (content: string) => void;
  onDirtyChanged: (dirty: boolean) => void;
  onToast: (message: string, tone?: 'info' | 'error') => void;
}

export class StudioController {
  public readonly toolbar: StudioToolbar;
  public readonly editorPane: HTMLElement;
  public readonly textarea: HTMLTextAreaElement;

  private strings: UiStrings;
  private host: StudioControllerHost;
  private statsEl: HTMLElement;
  private dirtyDotEl: HTMLElement;
  private dirty = false;
  private editDebounce: number | null = null;

  constructor(strings: UiStrings, host: StudioControllerHost) {
    this.strings = strings;
    this.host = host;

    this.toolbar = new StudioToolbar(strings, {
      onInline: (kind) => this.runInline(kind),
      onLinePrefix: (kind) => this.runLinePrefix(kind),
      onInsertZwnj: () => this.insertZwnj(),
      onCodeBlock: () =>
        this.applyOp(
          applyCodeBlock(
            this.textarea.value,
            this.textarea.selectionStart,
            this.textarea.selectionEnd - this.textarea.selectionStart,
          ),
        ),
      onDivider: () =>
        this.applyOp(
          applyBlockInsert(
            this.textarea.value,
            this.textarea.selectionStart,
            this.textarea.selectionEnd - this.textarea.selectionStart,
            '---',
          ),
        ),
      onTable: () => this.openTableModal(),
      onLink: () => this.openLinkModal(),
      onImage: () => void this.pickAndInsertImage(),
      onUndo: () => this.execHistory('undo'),
      onRedo: () => this.execHistory('redo'),
      onTemplates: () => this.openTemplatesModal(),
      onGuide: () => this.openGuideModal(),
      onSave: () => void this.save(false),
      onSaveAs: () => void this.save(true),
      onExportHtml: () => void this.exportHtml(),
    });
    this.toolbar.el.hidden = true;

    this.editorPane = document.createElement('section');
    this.editorPane.className = 'editor-pane';
    this.editorPane.hidden = true;

    this.textarea = document.createElement('textarea');
    this.textarea.className = 'editor-textarea';
    this.textarea.spellcheck = false;
    this.textarea.setAttribute('autocapitalize', 'sentences');
    this.textarea.setAttribute('autocomplete', 'off');
    this.textarea.placeholder = strings.editorPlaceholder;
    this.textarea.setAttribute('aria-label', 'Markdown Editor');

    const statusBar = document.createElement('div');
    statusBar.className = 'editor-statusbar';
    statusBar.dir = strings.chromeDir;

    const statusLeft = document.createElement('span');
    statusLeft.className = 'editor-status-left';
    this.dirtyDotEl = document.createElement('span');
    this.dirtyDotEl.className = 'editor-dirty-dot';
    this.dirtyDotEl.hidden = true;
    this.statsEl = document.createElement('span');
    statusLeft.append(this.dirtyDotEl, this.statsEl);

    statusBar.append(statusLeft);
    this.editorPane.append(this.textarea, statusBar);

    this.bindEditorEvents();
  }

  private bindEditorEvents(): void {
    this.textarea.addEventListener('input', () => {
      this.setDirty(true);
      this.updateStatsAndState();
      this.schedulePreviewSync();
    });

    const syncCursor = (): void => this.updateStatsAndState();
    this.textarea.addEventListener('keyup', syncCursor);
    this.textarea.addEventListener('mouseup', syncCursor);
    this.textarea.addEventListener('touchend', syncCursor, { passive: true });
    this.textarea.addEventListener('select', syncCursor);
    this.textarea.addEventListener('focus', syncCursor);

    this.textarea.addEventListener('keydown', (e) => {
      const ctrl = e.ctrlKey || e.metaKey;
      if (e.key === 'Enter' && !ctrl && !e.altKey && !e.shiftKey) {
        const op = handleEnterKey(
          this.textarea.value,
          this.textarea.selectionStart,
          this.textarea.selectionEnd - this.textarea.selectionStart,
        );
        if (op.changed) {
          e.preventDefault();
          this.applyOp(op);
        }
        return;
      }

      if (e.key === 'Tab' && !ctrl && !e.altKey) {
        e.preventDefault();
        const op = handleTabKey(
          this.textarea.value,
          this.textarea.selectionStart,
          this.textarea.selectionEnd - this.textarea.selectionStart,
          e.shiftKey,
        );
        this.applyOp(op);
        return;
      }

      if (ctrl && !e.altKey) {
        const k = e.key.toLowerCase();
        if (k === 'b') {
          e.preventDefault();
          this.runInline('Bold');
        } else if (k === 'i') {
          e.preventDefault();
          this.runInline('Italic');
        } else if (k === 'k') {
          e.preventDefault();
          this.openLinkModal();
        } else if (k === '1') {
          e.preventDefault();
          this.runLinePrefix('H1');
        } else if (k === '2') {
          e.preventDefault();
          this.runLinePrefix('H2');
        } else if (k === '3') {
          e.preventDefault();
          this.runLinePrefix('H3');
        }
      }
    });
  }

  public isDirty(): boolean {
    return this.dirty;
  }

  public setDirty(dirty: boolean): void {
    if (this.dirty === dirty) return;
    this.dirty = dirty;
    this.dirtyDotEl.hidden = !dirty;
    this.toolbar.setDirty(dirty);
    this.host.onDirtyChanged(dirty);
  }

  public setContent(content: string, effectiveDir: 'ltr' | 'rtl' | 'auto'): void {
    if (this.editDebounce !== null) {
      window.clearTimeout(this.editDebounce);
      this.editDebounce = null;
    }
    this.textarea.value = content;
    this.textarea.dir = effectiveDir;
    this.textarea.lang = effectiveDir === 'rtl' ? 'fa' : 'en';
    this.updateStatsAndState();
  }

  public setDirection(effectiveDir: 'ltr' | 'rtl' | 'auto'): void {
    this.textarea.dir = effectiveDir;
    this.textarea.lang = effectiveDir === 'rtl' ? 'fa' : 'en';
  }

  public setVisible(mode: WorkspaceMode): void {
    const editing = mode !== 'read';
    this.toolbar.el.hidden = !editing;
    this.editorPane.hidden = !editing;
    if (editing) {
      this.updateStatsAndState();
    }
  }

  public getCurrentText(): string {
    const doc = this.host.getCurrentDoc();
    return this.dirty ? this.textarea.value : (doc ? doc.content : this.textarea.value);
  }

  public jumpToSectionMarkdown(sectionMarkdown: string, fallbackHeadingText: string): void {
    const raw = this.textarea.value;
    if (!raw) return;

    let idx = -1;
    const firstLine = sectionMarkdown.split(/\r?\n/, 1)[0]?.trim();
    if (sectionMarkdown) idx = raw.indexOf(sectionMarkdown);
    if (idx < 0 && firstLine) idx = raw.indexOf(firstLine);
    if (idx < 0 && fallbackHeadingText) idx = raw.indexOf(fallbackHeadingText);
    if (idx < 0) return;

    const lineNumber = raw.slice(0, idx).split('\n').length - 1;
    const totalLines = Math.max(1, raw.split('\n').length);
    const ratio = lineNumber / totalLines;

    this.textarea.focus();
    this.textarea.setSelectionRange(idx, idx);
    if (this.textarea.scrollHeight > this.textarea.clientHeight) {
      this.textarea.scrollTop = Math.max(
        0,
        Math.round(ratio * this.textarea.scrollHeight - 40),
      );
    }
    this.updateStatsAndState();
  }

  public togglePreviewCheckbox(ordinal: number, checked: boolean): void {
    const op = applyCheckboxToggleByIndex(this.textarea.value, ordinal, checked);
    if (op.changed) {
      this.applyOp(op, false);
    }
  }

  public async insertImageFromPath(imagePath: string): Promise<void> {
    if (!isTauriRuntime()) return;
    try {
      const doc = this.host.getCurrentDoc();
      const docPath = doc && doc.path ? doc.path : null;
      const ref = await resolveEditorImagePath(docPath, imagePath);
      const snippet = '![' + ref.alt + '](' + ref.markdownPath + ')';
      const op = applyBlockInsert(
        this.textarea.value,
        this.textarea.selectionStart,
        this.textarea.selectionEnd - this.textarea.selectionStart,
        snippet,
      );
      this.applyOp(op);
    } catch {
      this.host.onToast(this.strings.readFileError, 'error');
    }
  }

  public openGuideModal(): void {
    showMarkdownGuideModal(this.strings, (snippet) => {
      const op = applyBlockInsert(
        this.textarea.value,
        this.textarea.selectionStart,
        this.textarea.selectionEnd - this.textarea.selectionStart,
        snippet,
      );
      this.applyOp(op);
    });
  }

  public openTemplatesModal(): void {
    showTemplatesModal(this.strings, (tpl) => {
      if (this.dirty && !window.confirm(this.strings.unsavedPrompt)) return;
      this.host.onTemplateApplied(tpl.content);
    });
  }

  public async save(forceSaveAs: boolean): Promise<boolean> {
    if (!isTauriRuntime()) return false;
    const doc = this.host.getCurrentDoc();
    const textToSave = this.getCurrentText();

    // Direct in-place save when document already has a local path
    if (!forceSaveAs && doc && doc.path) {
      try {
        const saved = await saveMarkdownFile(doc.path, textToSave);
        this.setDirty(false);
        this.host.onDocumentSaved(saved);
        triggerHaptic('confirm');
        this.host.onToast(this.strings.savedNotice + ' — ' + saved.fileName, 'info');
        return true;
      } catch {
        this.host.onToast(this.strings.saveFailedError, 'error');
        return false;
      }
    }

    // Save As or first-time save -> Material 3 Save Sheet (Varaq Library OR Device Storage SAF)
    const suggested = doc && doc.fileName ? doc.fileName : this.strings.untitledName;
    return new Promise<boolean>((resolve) => {
      showSaveDocumentSheet(this.strings, suggested, {
        canSaveToDevice: isAndroidNative(),
        onSaveToLibrary: async (fileName) => {
          try {
            const saved = await saveMarkdownToLibrary(fileName, textToSave);
            this.setDirty(false);
            this.host.onDocumentSaved(saved);
            triggerHaptic('confirm');
            this.host.onToast(this.strings.savedNotice + ' — ' + saved.fileName, 'info');
            resolve(true);
          } catch {
            this.host.onToast(this.strings.saveFailedError, 'error');
            resolve(false);
          }
        },
        onSaveToDevice: async (fileName) => {
          try {
            const saved = await saveMarkdownToLibrary(fileName, textToSave);
            this.setDirty(false);
            this.host.onDocumentSaved(saved);
            const res = await exportDocumentViaSaf(saved.fileName, 'text/markdown', saved.path);
            if (res.ok) {
              triggerHaptic('confirm');
              this.host.onToast(
                this.strings.savedToDeviceNotice + (res.name ? ' — ' + res.name : ''),
                'info',
              );
              resolve(true);
            } else if (!res.cancelled) {
              this.host.onToast(this.strings.saveFailedError, 'error');
              resolve(false);
            } else {
              resolve(true);
            }
          } catch {
            this.host.onToast(this.strings.saveFailedError, 'error');
            resolve(false);
          }
        },
      });
    });
  }

  public async ensureSavedLocalPath(): Promise<string | null> {
    const doc = this.host.getCurrentDoc();
    if (!doc) return null;
    if (doc.path && !this.dirty) return doc.path;
    if (doc.path && this.dirty) {
      const ok = await this.save(false);
      return ok ? this.host.getCurrentDoc()?.path ?? null : null;
    }
    const baseName = doc.fileName || this.strings.untitledName;
    try {
      const saved = await saveMarkdownToLibrary(baseName, this.getCurrentText());
      this.setDirty(false);
      this.host.onDocumentSaved(saved);
      return saved.path;
    } catch {
      return null;
    }
  }

  public async exportHtml(): Promise<void> {
    if (!isTauriRuntime()) return;
    const doc = this.host.getCurrentDoc();
    const baseName = (doc && doc.fileName ? doc.fileName : 'Document').replace(
      /\.(md|markdown|mdown)$/i,
      '',
    );
    const htmlName = baseName + '.html';
    const libDir = this.host.getLibraryDir();
    const localHtmlPath = (libDir ? libDir + '/' : '') + htmlName;

    try {
      const html = buildStandaloneHtml(
        this.getCurrentText(),
        baseName,
        this.host.getDirectionMode(),
        doc ? doc.dirPath : '',
      );
      const writtenPath = await exportHtmlFile(localHtmlPath, html);
      if (isAndroidNative()) {
        const res = await exportDocumentViaSaf(htmlName, 'text/html', writtenPath);
        if (res.ok) {
          triggerHaptic('confirm');
          this.host.onToast(this.strings.htmlExportedNotice, 'info');
        } else if (!res.cancelled) {
          this.host.onToast(this.strings.saveFailedError, 'error');
        }
      } else {
        this.host.onToast(this.strings.htmlExportedNotice, 'info');
      }
    } catch {
      this.host.onToast(this.strings.saveFailedError, 'error');
    }
  }

  private insertZwnj(): void {
    const start = this.textarea.selectionStart;
    const end = this.textarea.selectionEnd;
    this.applyOp({
      changed: true,
      replaceStart: start,
      replaceLength: end - start,
      replacement: '\u200c',
      newSelectionStart: start + 1,
      newSelectionLength: 0,
    });
  }

  private runInline(kind: InlineFormatKind): void {
    const op = applyInline(
      this.textarea.value,
      this.textarea.selectionStart,
      this.textarea.selectionEnd - this.textarea.selectionStart,
      kind,
    );
    this.applyOp(op);
  }

  private runLinePrefix(kind: LinePrefixKind): void {
    const op = applyLinePrefix(
      this.textarea.value,
      this.textarea.selectionStart,
      this.textarea.selectionEnd - this.textarea.selectionStart,
      kind,
    );
    this.applyOp(op);
  }

  private openTableModal(): void {
    showTableBuilderModal(this.strings, (mdTable) => {
      const op = applyBlockInsert(
        this.textarea.value,
        this.textarea.selectionStart,
        this.textarea.selectionEnd - this.textarea.selectionStart,
        mdTable,
        'Column 1',
      );
      this.applyOp(op);
    });
  }

  private openLinkModal(): void {
    const target = getLinkTarget(
      this.textarea.value,
      this.textarea.selectionStart,
      this.textarea.selectionEnd - this.textarea.selectionStart,
    );
    showLinkModal(this.strings, target.displayText, (label, url) => {
      const rep = '[' + label + '](' + url + ')';
      this.applyOp({
        changed: true,
        replaceStart: target.replaceStart,
        replaceLength: target.replaceLength,
        replacement: rep,
        newSelectionStart: target.replaceStart + rep.length,
        newSelectionLength: 0,
      });
    });
  }

  private async pickAndInsertImage(): Promise<void> {
    if (!isTauriRuntime()) return;
    const picked = await pickImageFileDialog();
    if (picked) {
      await this.insertImageFromPath(picked);
    }
  }

  private execHistory(cmd: 'undo' | 'redo'): void {
    this.textarea.focus();
    try {
      document.execCommand(cmd);
    } catch {
      // Ignored in non-supporting environments
    }
    this.updateStatsAndState();
  }

  private applyOp(op: EditOp, focusEditor = true): void {
    if (!op.changed) return;
    if (focusEditor) this.textarea.focus();

    const scrollTop = this.textarea.scrollTop;
    try {
      this.textarea.setSelectionRange(op.replaceStart, op.replaceStart + op.replaceLength);
      if (typeof document.execCommand === 'function') {
        const ok = document.execCommand('insertText', false, op.replacement);
        if (!ok) {
          this.textarea.value = applyEditOpToString(this.textarea.value, op);
        }
      } else {
        this.textarea.value = applyEditOpToString(this.textarea.value, op);
      }
    } catch {
      this.textarea.value = applyEditOpToString(this.textarea.value, op);
    }

    this.textarea.setSelectionRange(
      op.newSelectionStart,
      op.newSelectionStart + op.newSelectionLength,
    );
    this.textarea.scrollTop = scrollTop;

    this.setDirty(true);
    this.updateStatsAndState();
    this.host.onContentEdited(this.textarea.value);
  }

  private schedulePreviewSync(): void {
    if (this.editDebounce !== null) {
      window.clearTimeout(this.editDebounce);
    }
    const delay = this.textarea.value.length > 50000 ? 320 : 120;
    this.editDebounce = window.setTimeout(() => {
      this.editDebounce = null;
      this.host.onContentEdited(this.textarea.value);
    }, delay);
  }

  private updateStatsAndState(): void {
    const val = this.textarea.value;
    const chars = val.length;
    const lines = chars === 0 ? 0 : val.split('\n').length;
    const trimmed = val.trim();
    const words = trimmed ? trimmed.split(/\s+/).length : 0;
    this.statsEl.textContent = this.strings.statsSummary(lines, words, chars);

    const st = inspectFormatState(
      val,
      this.textarea.selectionStart,
      this.textarea.selectionEnd - this.textarea.selectionStart,
    );
    this.toolbar.updateActiveState(st);
  }
}
