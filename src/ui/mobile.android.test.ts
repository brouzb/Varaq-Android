// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { VaraqApp } from './app';

describe('Varaq Android mobile UX behaviors', () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="app"></div>';
    window.localStorage.clear();
  });

  it('inserts ZWNJ from the keyboard accessory rail and wraps tables cleanly with col count', async () => {
    const root = document.getElementById('app')!;
    const app = new VaraqApp(root);
    await app.init();

    app.renderOpenedDocument({
      path: '/data/user/0/com.varaq.app/files/library/fa.md',
      fileName: 'fa.md',
      dirPath: '/data/user/0/com.varaq.app/files/library',
      content: '| ستون ۱ | ستون ۲ |\n| :---: | :---: |\n| الف | ب |',
    });

    const wrap = root.querySelector<HTMLElement>('.table-scroll-wrap');
    expect(wrap).not.toBeNull();
    const tbl = wrap?.querySelector<HTMLTableElement>('table');
    expect(tbl?.dataset.cols).toBe('2');
    expect(tbl?.dataset.wide).toBe('false');

    app.setWorkspaceMode('edit');
    const ta = root.querySelector<HTMLTextAreaElement>('.editor-textarea')!;
    ta.value = 'میخواهم';
    ta.setSelectionRange(2, 2);

    const zwnjBtn = root.querySelector<HTMLButtonElement>('[data-action="insert-zwnj"]')!;
    expect(zwnjBtn).not.toBeNull();
    zwnjBtn.click();

    expect(ta.value).toBe('می\u200cخواهم');
  });

  it('shows filename, left Outline chip with heading count, Home Exit button, and persists reading scroll across reopen', async () => {
    const root = document.getElementById('app')!;
    const app = new VaraqApp(root);
    await app.init();

    // Home view shows Exit button
    const exitBtn = root.querySelector<HTMLButtonElement>('[data-action="exit-app"]')!;
    expect(exitBtn).not.toBeNull();
    expect(exitBtn.hidden).toBe(false);

    app.renderOpenedDocument({
      path: '/data/user/0/com.varaq.app/files/library/manual.md',
      fileName: 'manual.md',
      dirPath: '/data/user/0/com.varaq.app/files/library',
      content: '# Chapter 1\n\nText\n\n## Chapter 2\n\nMore text',
    });

    expect(root.querySelector('.toolbar-filename')?.textContent).toBe('manual.md');
    const outlineChip = root.querySelector<HTMLButtonElement>('[data-action="outline-chip"]')!;
    expect(outlineChip.textContent).toContain('2');

    // Simulate reading halfway down and returning Home
    const scroller = root.querySelector<HTMLElement>('.doc-scroller')!;
    scroller.scrollTop = 640;
    app.goHome();

    // Reopen same filename from a different path (simulating Android SAF Open File) -> restores 640
    app.renderOpenedDocument({
      path: '/storage/emulated/0/Download/manual.md',
      fileName: 'manual.md',
      dirPath: '/storage/emulated/0/Download',
      content: '# Chapter 1\n\nText\n\n## Chapter 2\n\nMore text',
    });
    expect(scroller.scrollTop).toBe(640);
  });

  it('handles Android Back stack cleanly: Sheet -> Edit -> Home -> Exit', async () => {
    const root = document.getElementById('app')!;
    const app = new VaraqApp(root);
    await app.init();

    app.renderOpenedDocument({
      path: '/data/user/0/com.varaq.app/files/library/note.md',
      fileName: 'note.md',
      dirPath: '/data/user/0/com.varaq.app/files/library',
      content: '# Title\n\nBody',
    });

    const shell = root.querySelector<HTMLElement>('.app-shell')!;
    app.setWorkspaceMode('edit');

    root.querySelector<HTMLButtonElement>('[data-action="md-guide"]')!.click();
    expect(document.querySelector('.varaq-modal')).not.toBeNull();

    expect(window.__varaqHandleBack?.()).toBe('handled');
    expect(document.querySelector('.varaq-modal')).toBeNull();

    expect(window.__varaqHandleBack?.()).toBe('handled');
    expect(shell.dataset.view).toBe('read');

    expect(window.__varaqHandleBack?.()).toBe('handled');
    expect(shell.dataset.view).toBe('empty');

    expect(window.__varaqHandleBack?.()).toBe('exit');
  });

  it('keeps the document utility bar always visible and adjusts font size via inline A-/100%/A+ controls', async () => {
    const root = document.getElementById('app')!;
    const app = new VaraqApp(root);
    await app.init();

    app.renderOpenedDocument({
      path: '/data/user/0/com.varaq.app/files/library/guide.md',
      fileName: 'guide.md',
      dirPath: '/data/user/0/com.varaq.app/files/library',
      content: '# Section 1\n\nParagraph',
    });

    const subbar = root.querySelector<HTMLElement>('.doc-subbar')!;
    expect(subbar.hidden).toBe(false);
    expect(subbar.dataset.hidden).toBeUndefined();

    const zoomIn = root.querySelector<HTMLButtonElement>('[data-action="zoom-in"]')!;
    const zoomOut = root.querySelector<HTMLButtonElement>('[data-action="zoom-out"]')!;
    const zoomReset = root.querySelector<HTMLButtonElement>('[data-action="zoom-reset"]')!;

    expect(zoomReset.textContent).toBe('100%');
    zoomIn.click();
    expect(zoomReset.textContent).toBe('110%');
    expect(document.documentElement.style.getPropertyValue('--zoom')).toBe('1.1');

    zoomOut.click();
    zoomOut.click();
    expect(zoomReset.textContent).toBe('90%');

    zoomReset.click();
    expect(zoomReset.textContent).toBe('100%');
    expect(root.querySelector('.read-progress-fill')).not.toBeNull();
  });

  it('defers preview re-rendering in single-pane Edit mode until switching back to Read', async () => {
    const root = document.getElementById('app')!;
    const app = new VaraqApp(root);
    await app.init();

    app.renderOpenedDocument({
      path: '/data/user/0/com.varaq.app/files/library/big.md',
      fileName: 'big.md',
      dirPath: '/data/user/0/com.varaq.app/files/library',
      content: '# Initial Heading',
    });

    app.setWorkspaceMode('edit');
    const ta = root.querySelector<HTMLTextAreaElement>('.editor-textarea')!;
    ta.value = '# Updated Heading';
    ta.dispatchEvent(new Event('input', { bubbles: true }));

    // Preview DOM stays untouched while in single-pane Edit mode (zero typing lag)
    expect(root.querySelector('.markdown-body h1')?.textContent).toContain('Initial Heading');

    // Switching back to Read flushes the updated Markdown immediately
    app.setWorkspaceMode('read');
    expect(root.querySelector('.markdown-body h1')?.textContent).toContain('Updated Heading');
  });

  it('recovers unsaved auto-draft on Home and supports in-app Persian/English language switch', async () => {
    window.localStorage.setItem(
      'varaq_autodraft_v1',
      JSON.stringify({
        path: '',
        fileName: 'MyNote.md',
        content: '# Recovered Note',
        updatedAt: Date.now(),
      }),
    );

    const root = document.getElementById('app')!;
    const app = new VaraqApp(root);
    await app.init();

    const banner = root.querySelector('[data-draft-banner="true"]');
    expect(banner).not.toBeNull();
    expect(banner?.textContent).toContain('MyNote.md');

    root.querySelector<HTMLButtonElement>('[data-action="restore-draft"]')!.click();
    expect(root.querySelector<HTMLTextAreaElement>('.editor-textarea')?.value).toBe('# Recovered Note');

    // Switch app language to Persian dynamically without losing the open document
    app.setUiLanguage('fa');
    expect(root.querySelector('[data-action="outline-chip"]')?.textContent).toContain('فهرست');
    expect(root.querySelector<HTMLTextAreaElement>('.editor-textarea')?.value).toBe('# Recovered Note');

    // Material 3 Confirm Bottom Sheet opens instead of window.confirm when exiting with unsaved edits
    void app.handleExitApp();
    const confirmModal = document.querySelector('.varaq-modal');
    expect(confirmModal).not.toBeNull();
    document.querySelector<HTMLButtonElement>('[data-confirm-action="cancel"]')?.click();
    expect(document.querySelector('.varaq-modal')).toBeNull();
  });
});
