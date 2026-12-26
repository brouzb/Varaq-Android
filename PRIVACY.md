# Privacy Policy — Varaq Android

**Varaq Android is 100% offline, open-source, and collects zero user data.**

- **No telemetry or analytics:** Varaq does not track usage, crashes, device identifiers, or reading habits.
- **No ads or accounts:** No sign-in, no cloud lock-in, and no advertising SDKs.
- **Local-only processing:** Markdown rendering, editing, and PDF/EPUB-to-Markdown conversion run entirely on your device using the embedded Rust engine.
- **Scoped storage (Android SAF):** Varaq only accesses files and folders that you explicitly open, save, or share into the app. Temporary conversion inputs in cache are automatically cleared after conversion completes.
- **Note on Android permissions:** `INTERNET` is included by the Tauri WebView runtime template for localhost asset serving; Varaq makes no external network requests. `POST_NOTIFICATIONS` is only requested when running a background PDF/EPUB conversion to display progress and a Cancel button.
