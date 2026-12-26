# Varaq Android (ورق)

**Offline-first Markdown Reader, Studio Editor & PDF/EPUB Converter for Android — built with Rust, Tauri 2, TypeScript, and Kotlin.**

> Looking for the Windows desktop edition? See [**Varaq for Windows**](https://github.com/brouzb/Varaq).

---

## Why Varaq?

- **100% Offline & Private:** Zero ads, zero tracking, zero cloud accounts. Everything runs locally on your phone (~13.3 MB APK).
- **First-Class Persian (RTL) & Bilingual (BiDi) Typography:** Bundled **Vazirmatn**, **Inter**, and **JetBrains Mono** fonts, accurate RTL/LTR isolation for mixed Persian + English/code documents, ZWNJ preservation, and a dedicated **ZWNJ** key right above the Android keyboard.
- **Material 3 Reading Experience:** Always-docked utility bar with left **Outline (`N`)** drawer (section character counts + one-tap section copy), inline `A− / 100% / A+` text sizing, 2px reading progress indicator, Find-in-page, responsive centered tables, and automatic reading-position memory.
- **Fast Markdown Studio:** Single-row keyboard accessory rail (`Save`, `Undo/Redo`, `ZWNJ`, headings, lists, checklists, tables, `MD Guide`), deferred preview rendering for lag-free typing on large books, and automatic draft recovery.
- **Built-in Offline PDF & EPUB Converter:** Share PDF or EPUB files from any Android app directly to Varaq to convert them offline into clean Markdown with Persian glyph repair. *(Note: text-based PDFs and EPUBs convert directly; scanned image-only PDFs or files with damaged font encodings require OCR.)*
- **Bilingual UI:** Switch freely between **System**, **فارسی**, and **English** inside the app.

---

## Download & Install

1. Download **`Varaq_0.3.0_arm64.apk`** from [**GitHub Releases**](https://github.com/brouzb/Varaq-Android/releases/latest).
2. *(Optional)* Verify integrity against `SHA256SUMS.txt`.
3. Install on Android 10+ (`arm64-v8a` — covers modern Samsung, Pixel, Xiaomi, OnePlus, etc.).
4. **Automatic Updates:** Works out of the box with [**Obtainium**](https://github.com/ImranR98/Obtainium) by adding `https://github.com/brouzb/Varaq-Android`.

---

## معرفی فارسی (ورق اندروید)

**ورق (Varaq)** یک خواننده و ویرایشگر حرفه‌ای مارک‌داون و مبدل آفلاین **PDF و EPUB به Markdown** برای اندروید است که با **Rust + Tauri 2 + Kotlin** ساخته شده است:

- **کاملاً آفلاین و رایگان:** بدون تبلیغات، بدون ردیابی و بدون نیاز به اینترنت یا ساخت حساب کاربری.
- **پشتیبانی بومی از فارسی (RTL/BiDi):** فونت داخلی **وزیرمتن (Vazirmatn)**، ایزوله‌سازی خودکار کلمات انگلیسی و کد داخل متن فارسی، کلید اختصاصی **نیم‌فاصله (ZWNJ)** در نوار بالای کیبورد و تغییر زبان داخل برنامه (`سیستم | فارسی | English`).
- **تجربه مطالعه دقیق:** نوار ابزار همیشه ثابت شامل دکمه واضح **فهرست مطالب (Outline)** در سمت چپ با نمایش تعداد کاراکتر و کپی تک‌لمسی هر بخش، تغییر سریع اندازه فونت (`A− | ۱۰۰٪ | A+`)، نوار پیشرفت مطالعه و حافظه خودکار آخرین محل مطالعه.
- **تبدیل آفلاین PDF و EPUB:** فایل‌های PDF یا EPUB را از تلگرام یا فایل‌منیجر مستقیماً به ورق **Share** کنید تا به مارک‌داون تمیز تبدیل و در کتابخانه محلی ذخیره شوند. *(فایل‌های PDF اسکن‌شده یا دارای فونت رمزگذاری‌شده خراب ممکن است نیاز به OCR داشته باشند.)*

---

## Tech Stack & Architecture

- **Core & Converters:** Rust (`tauri 2`, `pdf-inspector`, `lopdf`, `zip`, `ammonia`, `serde`)
- **Frontend UI:** TypeScript, Vite, Material 3 CSS (`Vazirmatn`, `Inter`, `JetBrains Mono`), `marked`, `highlight.js`, `DOMPurify`
- **Android Native Bridge:** Kotlin (`MainActivity`, `VaraqAndroidBridge`, `ConversionForegroundService`, Android SAF, Edge-to-Edge `WindowInsets`, `FileProvider`)

## Development & Tests

```bash
# Install JS dependencies
npm install

# Run all 35 unit & mobile integration tests
npm test

# Type-check and build frontend
npm run build

# Run Rust library tests (18 tests)
cargo test --manifest-path src-tauri/Cargo.toml --lib

# Build Android arm64-v8a APK (requires Android SDK + NDK + aarch64-linux-android Rust target)
npx tauri android build --apk --target aarch64
```

## Privacy & License

- See [PRIVACY.md](PRIVACY.md) for our zero-data-collection commitment.
- Released under the [MIT License](LICENSE).
