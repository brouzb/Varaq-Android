import type { FormatState, InlineFormatKind, LinePrefixKind } from '../editor/ops';
import type { UiStrings } from '../i18n/strings';
import { triggerHaptic } from './bridge';
import { ICONS } from './icons';

export interface StudioToolbarCallbacks {
  onInline: (kind: InlineFormatKind) => void;
  onLinePrefix: (kind: LinePrefixKind) => void;
  onInsertZwnj: () => void;
  onCodeBlock: () => void;
  onDivider: () => void;
  onTable: () => void;
  onLink: () => void;
  onImage: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onTemplates: () => void;
  onGuide: () => void;
  onSave: () => void;
  onSaveAs: () => void;
  onExportHtml: () => void;
}

export class StudioToolbar {
  public readonly el: HTMLElement;
  private stateButtons = new Map<keyof FormatState, HTMLButtonElement>();
  private saveBtn!: HTMLButtonElement;
  private hintPillEl: HTMLElement;
  private hintTimer: number | null = null;

  constructor(strings: UiStrings, cb: StudioToolbarCallbacks) {
    this.el = document.createElement('div');
    this.el.className = 'studio-toolbar';
    this.el.setAttribute('role', 'toolbar');
    this.el.dir = 'ltr';

    this.hintPillEl = document.createElement('div');
    this.hintPillEl.className = 'studio-hint-pill';
    this.hintPillEl.setAttribute('role', 'status');
    this.hintPillEl.hidden = true;

    const showHint = (text: string): void => {
      if (!text) return;
      this.hintPillEl.textContent = text;
      this.hintPillEl.hidden = false;
      if (this.hintTimer !== null) window.clearTimeout(this.hintTimer);
      this.hintTimer = window.setTimeout(() => {
        this.hintPillEl.hidden = true;
        this.hintTimer = null;
      }, 2200);
    };

    const mkBtn = (
      label: string,
      syntaxHint: string,
      onClick: () => void,
      opts?: {
        icon?: string;
        stateKey?: keyof FormatState;
        primary?: boolean;
        extraClass?: string;
        action?: string;
        ariaLabel?: string;
      },
    ): HTMLButtonElement => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className =
        'studio-tool-btn' +
        (opts?.primary ? ' is-primary' : '') +
        (opts?.extraClass ? ' ' + opts.extraClass : '');
      btn.title = syntaxHint;
      btn.setAttribute('aria-label', opts?.ariaLabel || label || syntaxHint);
      if (opts?.action) btn.dataset.action = opts.action;
      if (opts?.icon) {
        btn.innerHTML = opts.icon + (label ? '<span>' + label + '</span>' : '');
      } else {
        btn.textContent = label;
      }

      // Keep soft keyboard open and textarea focused when tapping formatting buttons
      btn.addEventListener('mousedown', (e) => e.preventDefault());

      // Long-press shows syntax hint pill without dismissing keyboard
      let pressTimer: number | null = null;
      let longPressed = false;
      btn.addEventListener(
        'touchstart',
        () => {
          longPressed = false;
          pressTimer = window.setTimeout(() => {
            longPressed = true;
            triggerHaptic('longPress');
            showHint(syntaxHint);
          }, 430);
        },
        { passive: true },
      );
      const cancelPress = (): void => {
        if (pressTimer !== null) {
          window.clearTimeout(pressTimer);
          pressTimer = null;
        }
      };
      btn.addEventListener('touchmove', cancelPress, { passive: true });
      btn.addEventListener('touchend', cancelPress, { passive: true });
      btn.addEventListener('touchcancel', cancelPress, { passive: true });

      btn.addEventListener('click', (e) => {
        if (longPressed) {
          e.preventDefault();
          longPressed = false;
          return;
        }
        triggerHaptic('tap');
        onClick();
      });

      if (opts?.stateKey) {
        this.stateButtons.set(opts.stateKey, btn);
      }
      return btn;
    };

    const sep = (): HTMLElement => {
      const d = document.createElement('span');
      d.className = 'studio-tool-sep';
      d.setAttribute('aria-hidden', 'true');
      return d;
    };

    // Pinned Start Cluster: Save + Undo/Redo + ZWNJ (zero-width non-joiner for Persian)
    const pinnedStart = document.createElement('div');
    pinnedStart.className = 'studio-rail-pinned is-start';

    this.saveBtn = mkBtn('', strings.saveBtn + ' (Ctrl+S)', cb.onSave, {
      icon: ICONS.save,
      primary: true,
      ariaLabel: strings.saveBtn,
      extraClass: 'is-icon-only',
    });

    pinnedStart.append(
      this.saveBtn,
      mkBtn('', 'Undo', cb.onUndo, { icon: ICONS.undo, ariaLabel: 'Undo', extraClass: 'is-icon-only' }),
      mkBtn('', 'Redo', cb.onRedo, { icon: ICONS.redo, ariaLabel: 'Redo', extraClass: 'is-icon-only' }),
      mkBtn('ZWNJ', strings.zwnjHint, cb.onInsertZwnj, {
        extraClass: 'is-zwnj',
        action: 'insert-zwnj',
        ariaLabel: strings.zwnjBtn,
      }),
    );

    // Horizontally Scrollable Formatting Track
    const scrollTrack = document.createElement('div');
    scrollTrack.className = 'studio-rail-scroll';

    scrollTrack.append(
      mkBtn('B', 'Bold — **text**', () => cb.onInline('Bold'), {
        stateKey: 'bold',
        extraClass: 'is-strong',
      }),
      mkBtn('I', 'Italic — *text*', () => cb.onInline('Italic'), {
        stateKey: 'italic',
        extraClass: 'is-italic',
      }),
      mkBtn('H1', 'Heading 1 — # Main Title', () => cb.onLinePrefix('H1'), {
        stateKey: 'h1',
        extraClass: 'is-strong',
      }),
      mkBtn('H2', 'Heading 2 — ## Section', () => cb.onLinePrefix('H2'), { stateKey: 'h2' }),
      mkBtn('H3', 'Heading 3 — ### Sub-section', () => cb.onLinePrefix('H3'), { stateKey: 'h3' }),
      sep(),
      mkBtn('• List', 'Bullet List — - item', () => cb.onLinePrefix('Bullet'), { stateKey: 'bullet' }),
      mkBtn('1. List', 'Numbered List — 1. step', () => cb.onLinePrefix('Number'), { stateKey: 'number' }),
      mkBtn('☑ Task', 'Checklist — - [ ] task', () => cb.onLinePrefix('Check'), { stateKey: 'check' }),
      mkBtn('Quote', 'Blockquote — > note', () => cb.onLinePrefix('Quote'), { stateKey: 'quote' }),
      sep(),
      mkBtn('S', 'Strikethrough — ~~text~~', () => cb.onInline('Strike'), {
        stateKey: 'strike',
        extraClass: 'is-strike',
      }),
      mkBtn('Code', 'Inline Code — `code`', () => cb.onInline('Code'), {
        stateKey: 'code',
        extraClass: 'is-mono',
      }),
      mkBtn('Block', 'Multi-line Code Block', cb.onCodeBlock),
      mkBtn('Table', 'Centered Table — | Col 1 | Col 2 |', cb.onTable),
      mkBtn('Link', 'Clickable Link — [Text](URL)', cb.onLink),
      mkBtn('Image', 'Insert Image — ![Alt](path)', cb.onImage),
      mkBtn('---', 'Horizontal Divider — ---', cb.onDivider),
      sep(),
      mkBtn(strings.templatesBtn, strings.templatesModalTitle, cb.onTemplates, {
        icon: ICONS.templates,
      }),
      mkBtn('Clear', 'Clear Markdown Formatting on line', () => cb.onLinePrefix('ClearFormat')),
    );

    // Pinned End Cluster: MD Guide (educational discovery)
    const pinnedEnd = document.createElement('div');
    pinnedEnd.className = 'studio-rail-pinned is-end';
    pinnedEnd.append(
      mkBtn(strings.mdGuideBtn, strings.mdGuideTitle, cb.onGuide, {
        icon: ICONS.help,
        extraClass: 'is-guide',
        action: 'md-guide',
      }),
    );

    this.el.append(this.hintPillEl, pinnedStart, scrollTrack, pinnedEnd);
  }

  public updateActiveState(state: FormatState): void {
    for (const [key, btn] of this.stateButtons.entries()) {
      btn.dataset.active = String(Boolean(state[key]));
    }
  }

  public setDirty(isDirty: boolean): void {
    this.saveBtn.dataset.dirty = String(isDirty);
  }
}
