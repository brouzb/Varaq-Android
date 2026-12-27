# Changelog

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
