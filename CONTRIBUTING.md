# Contributing to Varaq Android

Contributions, bug reports, Persian/BiDi edge-case samples, and pull requests are welcome.

## Prerequisites

- Node.js 20+ & npm
- Rust stable toolchain (`rustup target add aarch64-linux-android` for Android builds)
- Android SDK & NDK (API 34+ / NDK 28+) and JDK 17+

## Development Workflow

1. Fork the repository and create a feature branch from `main`.
2. Run the automated test suites before opening a pull request:
   ```bash
   npm test
   npm run build
   cargo test --manifest-path src-tauri/Cargo.toml --lib
   ```
3. For Persian RTL/BiDi or Markdown rendering fixes, include a minimal test case in `src/markdown/` or `src/ui/mobile.android.test.ts`.
4. Keep the app strictly **offline-first** — pull requests introducing telemetry, analytics, or cloud account dependencies will not be accepted.
