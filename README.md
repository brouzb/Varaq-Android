<div align="center">
  <img src="src-tauri/icons/icon.png" alt="Varaq Android Logo" width="108" height="108" />
  <h1>Varaq Android (ورق)</h1>
  <p><strong>Offline-first Markdown Reader, Studio Editor &amp; PDF/EPUB Converter for Android</strong></p>
  <p>Built with Rust, Tauri 2, TypeScript, and Kotlin — engineered with native Persian (RTL/BiDi) typography.</p>

  <p>
    <a href="https://github.com/brouzb/Varaq-Android/releases/latest">
      <img src="https://img.shields.io/github/v/release/brouzb/Varaq-Android?style=flat-square&color=1480FA&label=Release" alt="Latest Release" />
    </a>
    <a href="https://github.com/brouzb/Varaq-Android/releases">
      <img src="https://img.shields.io/github/downloads/brouzb/Varaq-Android/total?style=flat-square&color=2E7D32&label=Downloads" alt="Downloads" />
    </a>
    <img src="https://img.shields.io/badge/Android-10%2B%20(arm64)-3DDC84?style=flat-square&logo=android&logoColor=white" alt="Android 10+ arm64" />
    <img src="https://img.shields.io/badge/100%25%20Offline-Zero%20Telemetry-1480FA?style=flat-square" alt="100% Offline" />
    <a href="LICENSE">
      <img src="https://img.shields.io/github/license/brouzb/Varaq-Android?style=flat-square" alt="MIT License" />
    </a>
  </p>

  <p>
    <a href="https://github.com/brouzb/Varaq-Android/releases/latest">Download APK</a> &bull;
    <a href="#features">Features</a> &bull;
    <a href="#معرفی-فارسی-ورق-اندروید">معرفی فارسی</a> &bull;
    <a href="PRIVACY.md">Privacy</a> &bull;
    <a href="https://github.com/brouzb/Varaq">Windows Desktop Edition</a>
  </p>
</div>

---

## Features

| Area | Highlights |
| :--- | :--- |
| **100% Offline & Private** | No accounts, no ads, no analytics, and no external network requests (~13.3 MB APK). |
| **Persian RTL & BiDi** | Bundled **Vazirmatn**, **Inter**, and **JetBrains Mono** fonts; automatic RTL/LTR isolation for mixed Persian + English/code; ZWNJ (`U+200C`) preservation and dedicated **ZWNJ** keyboard key. |
| **Material 3 Reader** | Always-docked two-row header with left **Outline (`N`)** drawer (section character counts + one-tap section copy), inline `A− / 100% / A+` font sizing, 2px reading progress bar, in-page Find, responsive centered tables, and persistent per-file scroll memory. |
| **Fast Markdown Studio** | Single-row keyboard accessory rail (`Save`, `Undo/Redo`, `ZWNJ`, headings, checklists, tables, `MD Guide`), deferred preview rendering for smooth typing on 100KB+ files, and automatic draft recovery. |
| **PDF & EPUB Converter** | Embedded Rust engine (`pdf-inspector`, `lopdf`, `zip`) with Persian presentation-form glyph repair, batch queue, Android **Share-to-Varaq**, foreground progress notification with Cancel, and automatic temp-cache cleanup. |
| **Bilingual Interface** | Instant in-app language switch between **System**, **فارسی**, and **English**, plus **Auto / Light / Dark** Material 3 themes. |

> **Note on PDF conversion:** Text-based PDFs and EPUBs convert offline directly on your device. Scanned image-only PDFs or files with damaged font encodings (missing `ToUnicode` maps) may require OCR first.

---

## Download & Installation

1. Download **`Varaq_0.3.2_arm64.apk`** from [**GitHub Releases**](https://github.com/brouzb/Varaq-Android/releases/latest).
2. *(Optional)* Verify the APK against `SHA256SUMS.txt` and our official signing certificate fingerprint in [SECURITY.md](SECURITY.md).
3. Install on **Android 10 or newer** (`arm64-v8a` — covers modern Samsung, Pixel, Xiaomi, OnePlus, etc.).
4. **Automatic Updates via Obtainium:** Add `https://github.com/brouzb/Varaq-Android` directly in [**Obtainium**](https://github.com/ImranR98/Obtainium).

---

## معرفی فارسی (ورق اندروید)

<div dir="rtl">

**ورق (Varaq)** یک خواننده و ویرایشگر حرفه‌ای مارک‌داون و مبدل آفلاین **PDF و EPUB به Markdown** برای اندروید است که با **Rust + Tauri 2 + Kotlin** ساخته شده است:

- **کاملاً آفلاین و رایگان:** بدون تبلیغات، بدون ردیابی و بدون نیاز به اینترنت یا حساب کاربری.
- **پشتیبانی بومی از فارسی (RTL/BiDi):** فونت داخلی **وزیرمتن (Vazirmatn)**، ایزوله‌سازی خودکار کلمات انگلیسی و کد داخل متن فارسی، کلید اختصاصی **نیم‌فاصله (ZWNJ)** در نوار ابزار بالای کیبورد و تغییر زبان داخل برنامه (**سیستم | فارسی | English**).
- **تجربه مطالعه دقیق Material 3:** نوار ابزار همیشه ثابت شامل چیپ **فهرست مطالب (Outline)** در سمت چپ با نمایش تعداد کاراکتر و کپی تک‌لمسی هر بخش، تغییر سریع اندازه فونت (**A− | ۱۰۰٪ | A+**)، خط پیشرفت مطالعه، جدول‌های خوانا روی موبایل و حافظه خودکار آخرین محل مطالعه.
- **تبدیل آفلاین PDF و EPUB:** فایل‌های PDF یا EPUB را از تلگرام یا فایل‌منیجر مستقیماً به ورق **Share** کنید تا به‌صورت آفلاین به مارک‌داون تمیز تبدیل و در کتابخانه محلی ذخیره شوند. *(فایل‌های PDF اسکن‌شده یا دارای فونت رمزگذاری‌شده خراب ممکن است نیاز به OCR داشته باشند.)*

</div>

---

## Architecture & Tech Stack

- **Core & Converters:** Rust (`tauri 2`, `pdf-inspector`, `lopdf`, `zip`, `ammonia`, `serde`)
- **Frontend UI:** TypeScript, Vite, Material 3 CSS (`Vazirmatn`, `Inter`, `JetBrains Mono`), `marked`, `highlight.js`, `DOMPurify`
- **Android Native Layer:** Kotlin (`MainActivity`, `VaraqAndroidBridge`, `ConversionForegroundService`, Android SAF, Edge-to-Edge `WindowInsets`, `FileProvider`)

## Building from Source & Tests

```bash
# Install frontend dependencies
npm install

# Run all 35 frontend & mobile integration tests (Vitest)
npm test

# Type-check and build web bundle
npm run build

# Run all 18 Rust library tests
cargo test --manifest-path src-tauri/Cargo.toml --lib

# Build Android arm64-v8a APK (requires Android SDK, NDK, and aarch64-linux-android Rust target)
npx tauri android build --apk --target aarch64
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for development guidelines.

---

## Development & Acknowledgments

Varaq Android is designed, architected, tested, and verified on physical Android hardware by [**Behrouz Rouzbehani**](https://github.com/brouzb), built through an AI-assisted engineering workflow with **Gemini 4 Neon** and backed by automated TypeScript (Vitest) and Rust unit test suites.

---

## Privacy, Security & License

- **Privacy:** Zero data collection — see [PRIVACY.md](PRIVACY.md).
- **Security & APK Verification:** Official signing fingerprint and reporting process — see [SECURITY.md](SECURITY.md).
- **License:** Released under the [MIT License](LICENSE).
