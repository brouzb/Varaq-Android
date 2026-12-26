import { APP_NAME } from '../appConfig';

export type UiLocale = 'en' | 'fa';

export interface UiStrings {
  locale: UiLocale;
  chromeDir: 'ltr' | 'rtl';
  homeBtn: string;
  homeTooltip: string;
  backToHome: string;
  exitBtn: string;
  outlineChipLabel: (count: number) => string;
  outlineGuideNote: string;
  resumedPositionNotice: string;
  unsavedTitle: string;
  discardBtn: string;
  languageGroupLabel: string;
  languageAuto: string;
  librarySearchPlaceholder: string;
  libraryNoMatch: string;
  draftRecoveryTitle: string;
  draftRestoreBtn: string;
  draftDiscardBtn: string;
  convertPdfFontNote: string;
  resumeDocPrefix: string;
  openFile: string;
  openFileShortcut: string;
  navBack: string;
  navForward: string;
  resizeSidebar: string;
  emptyPrimary: string;
  emptySecondary: string;
  emptyHint: string;
  recentFiles: string;
  libraryTitle: string;
  libraryEmpty: string;
  clearRecent: string;
  removeRecent: string;
  makeDefaultBtn: string;
  makeDefaultHint: string;
  directionAuto: string;
  directionLtr: string;
  directionRtl: string;
  directionGroupLabel: string;
  outline: string;
  tapOutlineHint: string;
  noHeadings: string;
  themeAuto: string;
  themeLight: string;
  themeDark: string;
  themeButtonTitle: string;
  textSizeLabel: string;
  zoomIn: string;
  zoomOut: string;
  zoomReset: string;
  findPlaceholder: string;
  findPrevious: string;
  findNext: string;
  findClose: string;
  findNoMatches: string;
  findMatchOf: (current: number, total: number) => string;
  copyCode: string;
  copiedCode: string;
  copySection: (heading: string) => string;
  sectionCopied: string;
  dropOverlayTitle: string;
  dropOverlaySubtitle: string;
  unsupportedFileError: string;
  readFileError: string;
  imageUnavailable: string;
  fileUpdatedNotice: string;
  // Studio & Converter strings
  newNoteBtn: string;
  convertBtn: string;
  modeRead: string;
  modeSplit: string;
  modeEdit: string;
  modeGroupLabel: string;
  saveBtn: string;
  saveAsBtn: string;
  saveCopyBtn: string;
  saveCopyTooltip: string;
  saveToDeviceBtn: string;
  saveToLibraryBtn: string;
  saveDialogTitle: string;
  fileNameLabel: string;
  exportHtmlBtn: string;
  shareBtn: string;
  printBtn: string;
  moreBtn: string;
  templatesBtn: string;
  mdGuideBtn: string;
  mdGuideTitle: string;
  mdGuideSubtitle: string;
  mdGuideInsertBtn: string;
  zwnjBtn: string;
  zwnjHint: string;
  longPressHint: string;
  doneEditingBtn: string;
  savedNotice: string;
  savedToDeviceNotice: string;
  saveFailedError: string;
  htmlExportedNotice: string;
  sharedNotice: string;
  unsavedPrompt: string;
  deleteDocBtn: string;
  deleteConfirm: string;
  untitledName: string;
  editorPlaceholder: string;
  statsSummary: (lines: number, words: number, chars: number) => string;
  // Convert panel
  convertTitle: string;
  convertSubtitle: string;
  convertDropTitle: string;
  convertDropHint: string;
  choosePdfEpubFiles: string;
  chooseFolderBtn: string;
  overwriteExistingLabel: string;
  cancelConvertBtn: string;
  convertActivityTitle: string;
  convertEmptyActivity: string;
  convertEditBtn: string;
  convertRevealBtn: string;
  convertProgress: (current: number, total: number, file: string) => string;
  convertDoneNotice: (ok: number, exists: number, skip: number, err: number) => string;
  convertCancelledNotice: string;
  convertQueuedAdded: (added: number, total: number) => string;
  convertAlreadyQueued: string;
  convertNoFilesFound: string;
  statusConverted: string;
  statusExists: string;
  statusSkipped: string;
  statusError: string;
  // Modals
  modalCancel: string;
  tableModalTitle: string;
  tableRowsLabel: string;
  tableColsLabel: string;
  tableInsertBtn: string;
  linkModalTitle: string;
  linkTextLabel: string;
  linkUrlLabel: string;
  linkInsertBtn: string;
  templatesModalTitle: string;
  templatesModalSubtitle: string;
}

const EN_STRINGS: UiStrings = {
  locale: 'en',
  chromeDir: 'ltr',
  homeBtn: 'Home',
  homeTooltip: 'Return to Home & Recent Files',
  backToHome: 'Back to Home',
  exitBtn: 'Exit',
  outlineChipLabel: (count) => (count > 0 ? 'Outline (' + count + ')' : 'Outline'),
  outlineGuideNote: 'Tap a heading to jump • Copy icon copies full section with char count',
  resumedPositionNotice: 'Resumed where you left off',
  unsavedTitle: 'Unsaved changes',
  discardBtn: 'Discard',
  languageGroupLabel: 'App language',
  languageAuto: 'System',
  librarySearchPlaceholder: 'Search library…',
  libraryNoMatch: 'No matching documents in library.',
  draftRecoveryTitle: 'Unsaved draft recovered:',
  draftRestoreBtn: 'Restore',
  draftDiscardBtn: 'Discard',
  convertPdfFontNote: 'Tip: Text-based PDFs and EPUBs convert offline with Persian BiDi repair. Scanned PDFs or files with damaged font encodings may need OCR.',
  resumeDocPrefix: 'Resume: ',
  openFile: 'Open File',
  openFileShortcut: '',
  navBack: 'Back',
  navForward: 'Forward',
  resizeSidebar: 'Resize outline',
  emptyPrimary: 'Read, Edit & Convert Offline',
  emptySecondary: 'خواندن، ویرایش و تبدیل PDF/EPUB به‌صورت ۱۰۰٪ آفلاین',
  emptyHint: 'Open .md, PDF, or EPUB from storage — or Share directly from Telegram & Files',
  recentFiles: 'Recent',
  libraryTitle: 'Varaq Library',
  libraryEmpty: 'No documents in your library yet. Tap New Note, Open File, or Convert PDF/EPUB.',
  clearRecent: 'Clear',
  removeRecent: 'Remove',
  makeDefaultBtn: 'Share files to ' + APP_NAME,
  makeDefaultHint: 'Tip: Use Share or Open With in Files, Telegram, or WhatsApp to send PDF, EPUB, or .md directly to ' + APP_NAME,
  directionAuto: 'Auto',
  directionLtr: 'LTR',
  directionRtl: 'RTL',
  directionGroupLabel: 'Text direction',
  outline: 'Outline',
  tapOutlineHint: 'Tap title for Outline',
  noHeadings: 'No headings in this document',
  themeAuto: 'System',
  themeLight: 'Light',
  themeDark: 'Dark',
  themeButtonTitle: 'Theme',
  textSizeLabel: 'Text Size',
  zoomIn: 'Larger text',
  zoomOut: 'Smaller text',
  zoomReset: 'Reset size',
  findPlaceholder: 'Find in document…',
  findPrevious: 'Previous match',
  findNext: 'Next match',
  findClose: 'Close search',
  findNoMatches: 'No matches',
  findMatchOf: (current, total) => String(current) + ' / ' + String(total),
  copyCode: 'Copy',
  copiedCode: 'Copied',
  copySection: (heading) => 'Copy section "' + heading + '"',
  sectionCopied: 'Section copied',
  dropOverlayTitle: 'Open or Convert Document',
  dropOverlaySubtitle: '.md, .markdown, .mdown, .pdf, .epub',
  unsupportedFileError: 'Unsupported file type. Open .md/.markdown/.mdown or pick .pdf/.epub to convert.',
  readFileError: 'Could not open the selected file.',
  imageUnavailable: 'Image unavailable offline or file missing',
  fileUpdatedNotice: 'Updated',
  newNoteBtn: 'New Note',
  convertBtn: 'Convert',
  modeRead: 'Read',
  modeSplit: 'Split',
  modeEdit: 'Edit',
  modeGroupLabel: 'Workspace mode',
  saveBtn: 'Save',
  saveAsBtn: 'Save As…',
  saveCopyBtn: 'Save As…',
  saveCopyTooltip: 'Save a copy to device storage or library',
  saveToDeviceBtn: 'Save to Device Storage…',
  saveToLibraryBtn: 'Save in Varaq Library',
  saveDialogTitle: 'Save Document',
  fileNameLabel: 'File name',
  exportHtmlBtn: 'Export HTML',
  shareBtn: 'Share .md',
  printBtn: 'Print / PDF',
  moreBtn: 'Document Options',
  templatesBtn: 'Templates',
  mdGuideBtn: 'MD Guide',
  mdGuideTitle: 'Markdown Guide',
  mdGuideSubtitle: 'Tap Insert on any card to drop a live example right at your cursor.',
  mdGuideInsertBtn: 'Insert',
  zwnjBtn: '‌نیم‌فاصله',
  zwnjHint: 'Zero-Width Non-Joiner (ZWNJ) — clean Persian spacing',
  longPressHint: 'Hold any toolbar button to preview its Markdown syntax',
  doneEditingBtn: 'Done',
  savedNotice: 'Saved',
  savedToDeviceNotice: 'Saved to device storage',
  saveFailedError: 'Could not save the file.',
  htmlExportedNotice: 'HTML exported',
  sharedNotice: 'Opened Share Sheet',
  unsavedPrompt: 'You have unsaved changes. Discard them and continue?',
  deleteDocBtn: 'Delete',
  deleteConfirm: 'Delete this document from Varaq Library?',
  untitledName: 'Untitled.md',
  editorPlaceholder: 'Start writing Markdown here, or tap MD Guide on the toolbar below…',
  statsSummary: (lines, words, chars) =>
    lines + ' lines  •  ' + words + ' words  •  ' + chars + ' chars',
  convertTitle: 'PDF & EPUB Converter',
  convertSubtitle: '100% offline native Rust engine — converted .md files are saved in your Varaq Library',
  convertDropTitle: 'Pick PDF/EPUB files or a folder — or Share from any app',
  convertDropHint: 'Single PDF/EPUB opens immediately; batch conversions keep running in a notification',
  choosePdfEpubFiles: 'Choose PDF / EPUB',
  chooseFolderBtn: 'Choose Folder',
  overwriteExistingLabel: 'Overwrite existing .md files',
  cancelConvertBtn: 'Cancel',
  convertActivityTitle: 'Conversion Queue',
  convertEmptyActivity: 'No conversions yet. Choose PDF/EPUB files or share them to Varaq.',
  convertEditBtn: 'Open',
  convertRevealBtn: 'Share',
  convertProgress: (current, total, file) =>
    'Converting ' + current + ' / ' + total + ' — ' + file,
  convertDoneNotice: (ok, exists, skip, err) =>
    'Done: ' + ok + ' converted, ' + exists + ' kept, ' + skip + ' skipped, ' + err + ' errors',
  convertCancelledNotice: 'Conversion cancelled',
  convertQueuedAdded: (added, total) =>
    '+' + added + ' added to queue (' + total + ' total)',
  convertAlreadyQueued: 'Already queued for conversion',
  convertNoFilesFound: 'No PDF or EPUB files found to convert',
  statusConverted: 'Converted',
  statusExists: 'Exists',
  statusSkipped: 'Skipped',
  statusError: 'Error',
  modalCancel: 'Close',
  tableModalTitle: 'Insert Table',
  tableRowsLabel: 'Rows',
  tableColsLabel: 'Columns',
  tableInsertBtn: 'Insert Table',
  linkModalTitle: 'Insert Link',
  linkTextLabel: 'Display Text',
  linkUrlLabel: 'URL',
  linkInsertBtn: 'Insert Link',
  templatesModalTitle: 'Starter Templates',
  templatesModalSubtitle: 'Pick a ready-made layout or start with a blank note.',
};

const FA_STRINGS: UiStrings = {
  locale: 'fa',
  chromeDir: 'rtl',
  homeBtn: 'خانه',
  homeTooltip: 'بازگشت به خانه و فایل‌های اخیر',
  backToHome: 'بازگشت به خانه',
  exitBtn: 'خروج',
  outlineChipLabel: (count) => (count > 0 ? 'فهرست (' + toPersianDigits(count) + ')' : 'فهرست'),
  outlineGuideNote: 'لمس سرفصل = پرش • آیکون کپی = کپی کل بخش همراه تعداد کاراکتر',
  resumedPositionNotice: 'ادامه از آخرین محل مطالعه',
  unsavedTitle: 'تغییرات ذخیره‌نشده',
  discardBtn: 'صرف‌نظر',
  languageGroupLabel: 'زبان برنامه',
  languageAuto: 'سیستم',
  librarySearchPlaceholder: 'جستجو در کتابخانه…',
  libraryNoMatch: 'سندی با این نام در کتابخانه پیدا نشد.',
  draftRecoveryTitle: 'پیش‌نویس ذخیره‌نشده پیدا شد:',
  draftRestoreBtn: 'بازیابی',
  draftDiscardBtn: 'حذف',
  convertPdfFontNote: 'نکته: فایل‌های PDF متنی و EPUB به‌صورت کاملاً آفلاین و با تعمیر حروف فارسی تبدیل می‌شوند. فایل‌های اسکن‌شده یا دارای فونت رمزگذاری‌شده خراب ممکن است نیاز به OCR داشته باشند.',
  resumeDocPrefix: 'ادامه: ',
  openFile: 'باز کردن فایل',
  openFileShortcut: '',
  navBack: 'بازگشت',
  navForward: 'جلو',
  resizeSidebar: 'تغییر عرض فهرست',
  emptyPrimary: 'خواندن، ویرایش و تبدیل ۱۰۰٪ آفلاین',
  emptySecondary: 'Read, Edit & Convert PDF/EPUB Offline',
  emptyHint: 'فایل .md، PDF یا EPUB را از حافظه باز کنید یا مستقیم از تلگرام و فایل‌منیجر به Varaq بفرستید',
  recentFiles: 'اخیر',
  libraryTitle: 'کتابخانه Varaq',
  libraryEmpty: 'هنوز سندی در کتابخانه نیست. روی یادداشت جدید، باز کردن فایل یا تبدیل PDF/EPUB بزنید.',
  clearRecent: 'پاک کردن',
  removeRecent: 'حذف',
  makeDefaultBtn: 'ارسال مستقیم از اپ‌های دیگر',
  makeDefaultHint: 'نکته: در تلگرام، واتساپ یا فایل‌منیجر گزینه Share یا Open With را بزنید و Varaq را انتخاب کنید.',
  directionAuto: 'خودکار',
  directionLtr: 'LTR',
  directionRtl: 'RTL',
  directionGroupLabel: 'جهت متن',
  outline: 'فهرست مطالب',
  tapOutlineHint: 'لمس عنوان برای فهرست',
  noHeadings: 'این سند سرفصلی ندارد',
  themeAuto: 'سیستم',
  themeLight: 'روشن',
  themeDark: 'تیره',
  themeButtonTitle: 'پوسته',
  textSizeLabel: 'اندازه متن',
  zoomIn: 'بزرگ‌تر',
  zoomOut: 'کوچک‌تر',
  zoomReset: 'اندازه اصلی',
  findPlaceholder: 'جستجو در سند…',
  findPrevious: 'نتیجه قبلی',
  findNext: 'نتیجه بعدی',
  findClose: 'بستن جستجو',
  findNoMatches: 'یافت نشد',
  findMatchOf: (current, total) => toPersianDigits(current) + ' / ' + toPersianDigits(total),
  copyCode: 'کپی',
  copiedCode: 'کپی شد',
  copySection: (heading) => 'کپی بخش «' + heading + '»',
  sectionCopied: 'بخش با تیتر کپی شد',
  dropOverlayTitle: 'باز کردن یا تبدیل سند',
  dropOverlaySubtitle: '.md، .markdown، .mdown، .pdf، .epub',
  unsupportedFileError: 'نوع فایل پشتیبانی نمی‌شود. فایل .md باز کنید یا .pdf/.epub را برای تبدیل انتخاب کنید.',
  readFileError: 'باز کردن فایل انتخاب‌شده ممکن نشد.',
  imageUnavailable: 'تصویر در دسترس نیست (آفلاین یا یافت نشد)',
  fileUpdatedNotice: 'به‌روزرسانی شد',
  newNoteBtn: 'یادداشت جدید',
  convertBtn: 'تبدیل PDF/EPUB',
  modeRead: 'مطالعه',
  modeSplit: 'دوسطحی',
  modeEdit: 'ویرایش',
  modeGroupLabel: 'حالت نمایش',
  saveBtn: 'ذخیره',
  saveAsBtn: 'ذخیره با نام…',
  saveCopyBtn: 'ذخیره با نام…',
  saveCopyTooltip: 'ذخیره نسخه در حافظه گوشی یا کتابخانه',
  saveToDeviceBtn: 'ذخیره در حافظه گوشی…',
  saveToLibraryBtn: 'ذخیره در کتابخانه Varaq',
  saveDialogTitle: 'ذخیره سند',
  fileNameLabel: 'نام فایل',
  exportHtmlBtn: 'خروجی HTML',
  shareBtn: 'اشتراک‌گذاری .md',
  printBtn: 'چاپ / PDF',
  moreBtn: 'گزینه‌های سند',
  templatesBtn: 'قالب‌ها',
  mdGuideBtn: 'راهنمای MD',
  mdGuideTitle: 'راهنمای بصری مارک‌داون',
  mdGuideSubtitle: 'روی «درج» بزنید تا نمونه زنده دقیقاً در محل مکان‌نما اضافه شود.',
  mdGuideInsertBtn: 'درج',
  zwnjBtn: 'نیم‌فاصله',
  zwnjHint: 'نیم‌فاصله (ZWNJ) — تایپ استاندارد فارسی بدون فاصله اضافه',
  longPressHint: 'برای دیدن سینتکس هر دکمه، انگشت را کمی روی آن نگه دارید',
  doneEditingBtn: 'پایان',
  savedNotice: 'ذخیره شد',
  savedToDeviceNotice: 'در حافظه گوشی ذخیره شد',
  saveFailedError: 'ذخیره فایل با خطا مواجه شد.',
  htmlExportedNotice: 'خروجی HTML ذخیره شد',
  sharedNotice: 'پنجره اشتراک‌گذاری باز شد',
  unsavedPrompt: 'تغییرات ذخیره‌نشده دارید. بدون ذخیره ادامه می‌دهید؟',
  deleteDocBtn: 'حذف',
  deleteConfirm: 'این سند از کتابخانه Varaq حذف شود؟',
  untitledName: 'Untitled.md',
  editorPlaceholder: 'اینجا بنویسید یا از نوار بالای کیبورد «راهنمای MD» را باز کنید…',
  statsSummary: (lines, words, chars) =>
    'خط: ' +
    toPersianDigits(lines) +
    '  •  کلمه: ' +
    toPersianDigits(words) +
    '  •  کاراکتر: ' +
    toPersianDigits(chars),
  convertTitle: 'تبدیل PDF و EPUB به مارک‌داون',
  convertSubtitle: 'موتور بومی و کاملاً آفلاین Rust — فایل‌های تبدیل‌شده در کتابخانه Varaq ذخیره می‌شوند',
  convertDropTitle: 'فایل یا پوشه انتخاب کنید — یا مستقیم از تلگرام و فایل‌منیجر Share کنید',
  convertDropHint: 'تبدیل تک‌فایل بلافاصله باز می‌شود؛ تبدیل گروهی با نوتیفیکیشن در پس‌زمینه ادامه می‌یابد',
  choosePdfEpubFiles: 'انتخاب PDF / EPUB',
  chooseFolderBtn: 'انتخاب پوشه',
  overwriteExistingLabel: 'رونویسی روی فایل‌های .md موجود',
  cancelConvertBtn: 'توقف',
  convertActivityTitle: 'صف و گزارش تبدیل',
  convertEmptyActivity: 'هنوز فایلی تبدیل نشده است. فایل انتخاب کنید یا به Varaq ارسال کنید.',
  convertEditBtn: 'باز کردن',
  convertRevealBtn: 'اشتراک‌گذاری',
  convertProgress: (current, total, file) =>
    'در حال تبدیل ' + toPersianDigits(current) + ' از ' + toPersianDigits(total) + ' — ' + file,
  convertDoneNotice: (ok, exists, skip, err) =>
    'پایان: ' +
    toPersianDigits(ok) +
    ' تبدیل، ' +
    toPersianDigits(exists) +
    ' حفظ‌شده، ' +
    toPersianDigits(skip) +
    ' ردشده، ' +
    toPersianDigits(err) +
    ' خطا',
  convertCancelledNotice: 'تبدیل متوقف شد',
  convertQueuedAdded: (added, total) =>
    toPersianDigits(added) + ' فایل به انتهای صف اضافه شد (مجموع ' + toPersianDigits(total) + ')',
  convertAlreadyQueued: 'این فایل‌ها از قبل در صف تبدیل هستند',
  convertNoFilesFound: 'هیچ فایل PDF یا EPUB قابل تبدیلی یافت نشد',
  statusConverted: 'تبدیل شد',
  statusExists: 'موجود است',
  statusSkipped: 'رد شد',
  statusError: 'خطا',
  modalCancel: 'بستن',
  tableModalTitle: 'درج جدول مارک‌داون',
  tableRowsLabel: 'تعداد سطر',
  tableColsLabel: 'تعداد ستون',
  tableInsertBtn: 'درج جدول',
  linkModalTitle: 'درج لینک',
  linkTextLabel: 'متن نمایشی',
  linkUrlLabel: 'آدرس (URL)',
  linkInsertBtn: 'درج لینک',
  templatesModalTitle: 'قالب‌های آماده',
  templatesModalSubtitle: 'یک ساختار آماده انتخاب کنید یا با یادداشت خالی شروع کنید.',
};

function toPersianDigits(num: number): string {
  return String(num).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
}

export function resolveUiLocale(systemLocale: string | null | undefined): UiLocale {
  const raw = (systemLocale || navigator.language || 'en').trim().toLowerCase();
  return raw.startsWith('fa') ? 'fa' : 'en';
}

export function getUiStrings(locale: UiLocale): UiStrings {
  return locale === 'fa' ? FA_STRINGS : EN_STRINGS;
}
