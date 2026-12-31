# Changelog

## v0.3.2 — External Open-With Isolation, EPUB Chapters & Full Format Support

### Fixes & Improvements
- **Isolated External Open-With & Share (`IncomingFileActivity`):** Opening PDF, EPUB, Markdown, or TXT files from Telegram or file managers now routes cleanly into Varaq's own Android task without hijacking the caller app's task.
- **Black-Screen Relaunch Fix:** Resolved cold-start intent race conditions, stopped premature temp inbox deletion on startup, disabled competing back-navigation teardown, and ensured detached processes exit cleanly so relaunching from Telegram never shows a black screen.
- **Full `.md`, `.txt`, `.epub`, `.pdf` Support:** Added first-class `.txt` reading, editing, saving, and sharing alongside magic-byte file type detection (`%PDF-`, EPUB ZIP containers) for extensionless shared files.
- **EPUB Chapter Outline Parity:** Added EPUB 2 (`toc.ncx`) and EPUB 3 (`nav.xhtml`) TOC parsing so EPUB chapters appear in the left `Outline (N)` drawer with live character counts, tap-to-jump, and one-tap full-chapter copy.
- **Reliable Per-File Reading Position Memory:** Unified case-insensitive path keys on Android and enabled instant reuse of previously converted PDF/EPUB library documents on `ACTION_VIEW` so reopening returns directly to your last reading position.

## v0.3.1 — Two-Row Material 3 Edit Toolbar

### Improvements
- **Two-Row Mobile Edit Dock:** Separated primary editor actions (`Save`, `Undo`, `Redo`, `ZWNJ`, `MD Guide`) onto Row 1 and gave formatting tools (`H1`–`H3`, Bold, Italic, Lists, Checklists, Tables, Links, Code) their own full-width horizontally scrollable Row 2 directly underneath with subtle edge fade, eliminating cramped single-row clipping on phones.

## v0.3.0 — Initial Public Android Release

### Highlights
- **Offline Markdown Reader & Studio Editor:** Material 3 two-row docked header with Back-to-Home navigation, full filename display, inline `A- / 100% / A+` font size controls, live 2px reading progress bar, in-document Find, and Save As in both Read and Edit modes.
- **First-Class Persian RTL & BiDi Support:** Automatic RTL/LTR detection, ZWNJ (`\u200c`) preservation, dedicated ZWNJ button on the single-row keyboard accessory rail, inline code/URL isolation, and bundled Vazirmatn + Inter + JetBrains Mono fonts.
- **Interactive Left Outline Sidebar:** Discoverable `Outline (N)` chip showing heading counts, live section character counts, one-tap section Markdown copy, and last-copied highlighting.
- **Offline PDF & EPUB to Markdown Converter:** Embedded Rust engine (`pdf-inspector`, `lopdf`, `zip`) with Persian presentation-form normalization, batch queue, Android Share-to-Varaq support, and foreground progress notification with Cancel action.
- **Reliability & Mobile Performance:** Collision-safe file staging, automatic cache cleanup after conversion, deferred preview rendering in single-pane Edit mode for smooth typing on 100KB+ documents, auto-draft recovery, persistent per-file scroll memory, and in-app `System | فارسی | English` language switching.
