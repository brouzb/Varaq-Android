import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import type { DirectionMode } from '../markdown/bidi';

export interface RecentFileEntry {
  path: string;
  name: string;
}

export interface LibraryEntry {
  path: string;
  name: string;
  sizeBytes: number;
  modifiedMs: number;
}

export interface PersistedState {
  recentFiles: RecentFileEntry[];
  perFileDirection: Record<string, string>;
  perFileScroll?: Record<string, number>;
  theme: 'auto' | 'light' | 'dark';
  zoom: number;
  sidebarOpen: boolean;
  sidebarWidth?: number;
  overwriteExisting?: boolean;
}

export interface StartupContext {
  initialFile: string | null;
  systemLocale: string;
  persisted: PersistedState;
  vibrancyMode: 'mica' | 'solid';
  appName: string;
  libraryDir?: string;
  deviceRamMb?: number;
  maxPdfMb?: number;
}

export interface OpenedDocument {
  path: string;
  fileName: string;
  dirPath: string;
  content: string;
}

export interface FileErrorPayload {
  code?: string;
  message?: string;
}

export interface EditorImageRef {
  alt: string;
  markdownPath: string;
}

export interface ConvertProgressEvent {
  current: number;
  total: number;
  queued?: number;
  file: string;
}

export interface ConvertItemEvent {
  status: 'ok' | 'exists' | 'skip' | 'error';
  file: string;
  folder: string;
  target: string;
  detail: string;
  canEdit: boolean;
}

export interface ConvertDoneEvent {
  ok: number;
  exists: number;
  skip: number;
  err: number;
  total?: number;
  cancelled: boolean;
}

export interface EnqueueResult {
  added: number;
  ignored: number;
  duplicates: number;
  totalInRun: number;
  wasAlreadyRunning: boolean;
}

export interface NativeInsets {
  top: number;
  bottom: number;
  left: number;
  right: number;
  ime: number;
}

export interface NativeIncomingFilesPayload {
  paths: string[];
  action: string;
}

export interface NativeIncomingTextPayload {
  text: string;
}

interface VaraqAndroidNative {
  isAndroidNative(): boolean;
  getCurrentInsets(): string;
  requestInsetsRefresh(): void;
  exitApp(): void;
  consumePendingEvents(): string;
  setSystemBarStyle(isDark: boolean): void;
  haptic(kind: 'tap' | 'confirm' | 'longPress'): void;
  pickDocuments(reqId: string, mode: string): void;
  createDocument(reqId: string, suggestedName: string, mimeType: string, sourceLocalPath: string): void;
  syncWriteBackToUri(localPath: string): boolean;
  hasExternalUriMapping(localPath: string): boolean;
  shareFile(localPath: string, mimeType: string): boolean;
  printCurrentDocument(jobName: string): boolean;
  startConversionNotification(total: number): void;
  updateConversionNotification(current: number, total: number, fileName: string): void;
  stopConversionNotification(): void;
  clearConvertInbox(): number;
}

interface NativeCallbackEnvelope {
  reqId: string;
  result: Record<string, unknown>;
}

interface NativeEventEnvelope {
  type: string;
  payload: Record<string, unknown>;
}

declare global {
  interface Window {
    VaraqAndroid?: VaraqAndroidNative;
    __varaqOnNativeCallback?: (rawJson: string) => void;
    __varaqOnNativeEvent?: (rawJson: string) => void;
    __varaqHandleBack?: () => 'handled' | 'exit';
  }
}

const pendingCallbacks = new Map<string, (res: Record<string, unknown>) => void>();
let callbackSeq = 1;

const insetsListeners = new Set<(insets: NativeInsets) => void>();
const incomingFilesListeners = new Set<(evt: NativeIncomingFilesPayload) => void>();
const incomingTextListeners = new Set<(evt: NativeIncomingTextPayload) => void>();
const cancelConvListeners = new Set<() => void>();

function dispatchNativeEnvelope(env: NativeEventEnvelope): void {
  if (!env || typeof env.type !== 'string') return;
  const payload = env.payload || {};
  if (env.type === 'insets') {
    const insets: NativeInsets = {
      top: Number(payload.top) || 0,
      bottom: Number(payload.bottom) || 0,
      left: Number(payload.left) || 0,
      right: Number(payload.right) || 0,
      ime: Number(payload.ime) || 0,
    };
    for (const fn of insetsListeners) fn(insets);
  } else if (env.type === 'incoming-files') {
    const paths = Array.isArray(payload.paths)
      ? payload.paths.filter((p): p is string => typeof p === 'string')
      : [];
    const action = typeof payload.action === 'string' ? payload.action : '';
    if (paths.length > 0) {
      for (const fn of incomingFilesListeners) fn({ paths, action });
    }
  } else if (env.type === 'incoming-text') {
    const text = typeof payload.text === 'string' ? payload.text : '';
    if (text.trim()) {
      for (const fn of incomingTextListeners) fn({ text });
    }
  } else if (env.type === 'cancel-conversion') {
    for (const fn of cancelConvListeners) fn();
  }
}

if (typeof window !== 'undefined') {
  window.__varaqOnNativeCallback = (rawJson: string): void => {
    try {
      const env = JSON.parse(rawJson) as NativeCallbackEnvelope;
      const resolver = pendingCallbacks.get(env.reqId);
      if (resolver) {
        pendingCallbacks.delete(env.reqId);
        resolver(env.result || {});
      }
    } catch {
      // Ignore malformed native callback payload
    }
  };

  window.__varaqOnNativeEvent = (rawJson: string): void => {
    try {
      const env = JSON.parse(rawJson) as NativeEventEnvelope;
      dispatchNativeEnvelope(env);
    } catch {
      // Ignore malformed native event payload
    }
  };
}

function getAndroidBridge(): VaraqAndroidNative | null {
  if (typeof window === 'undefined') return null;
  const b = window.VaraqAndroid;
  if (b && typeof b.isAndroidNative === 'function' && b.isAndroidNative()) {
    return b;
  }
  return null;
}

export function isAndroidNative(): boolean {
  return getAndroidBridge() !== null;
}

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export function assetUrlForPath(absPath: string): string {
  if (!isTauriRuntime()) {
    return absPath;
  }
  return convertFileSrc(absPath);
}

export function registerAndroidBackHandler(handler: () => boolean): void {
  if (typeof window === 'undefined') return;
  window.__varaqHandleBack = () => (handler() ? 'handled' : 'exit');
}

export function consumePendingNativeEvents(): void {
  const b = getAndroidBridge();
  if (!b) return;
  try {
    const raw = b.consumePendingEvents();
    const list = JSON.parse(raw) as NativeEventEnvelope[];
    if (Array.isArray(list)) {
      for (const item of list) {
        dispatchNativeEnvelope(item);
      }
    }
  } catch {
    // Ignore parse errors
  }
}

export function onNativeInsets(handler: (insets: NativeInsets) => void): () => void {
  insetsListeners.add(handler);
  return () => insetsListeners.delete(handler);
}

export function onNativeIncomingFiles(
  handler: (evt: NativeIncomingFilesPayload) => void,
): () => void {
  incomingFilesListeners.add(handler);
  return () => incomingFilesListeners.delete(handler);
}

export function onNativeIncomingText(
  handler: (evt: NativeIncomingTextPayload) => void,
): () => void {
  incomingTextListeners.add(handler);
  return () => incomingTextListeners.delete(handler);
}

export function onNativeCancelConversion(handler: () => void): () => void {
  cancelConvListeners.add(handler);
  return () => cancelConvListeners.delete(handler);
}

export function getCurrentNativeInsets(): NativeInsets | null {
  const b = getAndroidBridge();
  if (!b || typeof b.getCurrentInsets !== 'function') return null;
  try {
    const p = JSON.parse(b.getCurrentInsets()) as Record<string, unknown>;
    return {
      top: Number(p.top) || 0,
      bottom: Number(p.bottom) || 0,
      left: Number(p.left) || 0,
      right: Number(p.right) || 0,
      ime: Number(p.ime) || 0,
    };
  } catch {
    return null;
  }
}

export function requestNativeInsetsRefresh(): void {
  getAndroidBridge()?.requestInsetsRefresh?.();
}

export function exitAppNative(): boolean {
  const b = getAndroidBridge();
  if (!b || typeof b.exitApp !== 'function') return false;
  b.exitApp();
  return true;
}

export function triggerHaptic(kind: 'tap' | 'confirm' | 'longPress' = 'tap'): void {
  getAndroidBridge()?.haptic(kind);
}

export function setSystemBarStyle(isDark: boolean): void {
  getAndroidBridge()?.setSystemBarStyle(isDark);
}

export function startConversionNotification(total: number): void {
  getAndroidBridge()?.startConversionNotification(total);
}

export function updateConversionNotification(
  current: number,
  total: number,
  fileName: string,
): void {
  getAndroidBridge()?.updateConversionNotification(current, total, fileName);
}

export function stopConversionNotification(): void {
  getAndroidBridge()?.stopConversionNotification();
}

export function clearConvertInboxNative(): number {
  try {
    return getAndroidBridge()?.clearConvertInbox?.() ?? 0;
  } catch {
    return 0;
  }
}

export function shareFileNative(localPath: string, mimeType = 'text/markdown'): boolean {
  const b = getAndroidBridge();
  if (!b) return false;
  return b.shareFile(localPath, mimeType);
}

export function printDocumentNative(jobName: string): boolean {
  const b = getAndroidBridge();
  if (b) {
    return b.printCurrentDocument(jobName);
  }
  if (typeof window !== 'undefined' && typeof window.print === 'function') {
    window.print();
    return true;
  }
  return false;
}

function callNativeAsync(
  invokeNative: (reqId: string, bridge: VaraqAndroidNative) => void,
): Promise<Record<string, unknown>> {
  const b = getAndroidBridge();
  if (!b) {
    return Promise.resolve({ ok: false, cancelled: true });
  }
  const reqId = 'req_' + String(callbackSeq++);
  return new Promise((resolve) => {
    pendingCallbacks.set(reqId, resolve);
    try {
      invokeNative(reqId, b);
    } catch {
      pendingCallbacks.delete(reqId);
      resolve({ ok: false });
    }
  });
}

// ==================== TAURI RUST COMMANDS ====================

export async function getStartupContext(): Promise<StartupContext> {
  return invoke<StartupContext>('get_startup_context');
}

export async function listLibraryDocuments(): Promise<LibraryEntry[]> {
  return invoke<LibraryEntry[]>('list_library_documents');
}

export async function openMarkdownFile(path: string): Promise<OpenedDocument> {
  return invoke<OpenedDocument>('open_markdown_file', { path });
}

export async function saveMarkdownFile(path: string, content: string): Promise<OpenedDocument> {
  const doc = await invoke<OpenedDocument>('save_markdown_file', { path, content });
  const b = getAndroidBridge();
  if (b && b.hasExternalUriMapping(doc.path)) {
    b.syncWriteBackToUri(doc.path);
  }
  return doc;
}

export async function saveMarkdownToLibrary(
  fileName: string,
  content: string,
): Promise<OpenedDocument> {
  return invoke<OpenedDocument>('save_markdown_to_library', { fileName, content });
}

export async function deleteLibraryDocument(path: string): Promise<PersistedState> {
  return invoke<PersistedState>('delete_library_document', { path });
}

export async function exportHtmlFile(path: string, html: string): Promise<string> {
  return invoke<string>('export_html_file', { path, html });
}

export async function exportDocumentViaSaf(
  suggestedName: string,
  mimeType: string,
  sourceLocalPath: string,
): Promise<{ ok: boolean; name?: string; cancelled?: boolean; error?: string }> {
  const res = await callNativeAsync((reqId, b) => {
    b.createDocument(reqId, suggestedName, mimeType, sourceLocalPath);
  });
  return {
    ok: Boolean(res.ok),
    name: typeof res.name === 'string' ? res.name : undefined,
    cancelled: Boolean(res.cancelled),
    error: typeof res.error === 'string' ? res.error : undefined,
  };
}

export async function resolveEditorImagePath(
  docPath: string | null,
  imagePath: string,
): Promise<EditorImageRef> {
  return invoke<EditorImageRef>('resolve_editor_image_path', { docPath, imagePath });
}

export async function startConversion(
  paths: string[],
  overwrite: boolean,
  useLibraryOutput = true,
): Promise<EnqueueResult> {
  return invoke<EnqueueResult>('start_conversion', {
    paths,
    overwrite,
    useLibraryOutput,
  });
}

export async function cancelConversion(): Promise<void> {
  return invoke<void>('cancel_conversion');
}

export async function revealInExplorer(path: string): Promise<void> {
  // On Android, "Reveal" shares or opens the converted file via system Share Sheet.
  shareFileNative(path, path.toLowerCase().endsWith('.md') ? 'text/markdown' : '*/*');
}

export async function resolveAndOpenRelative(
  baseFile: string,
  relativePath: string,
): Promise<OpenedDocument> {
  return invoke<OpenedDocument>('resolve_and_open_relative', {
    baseFile,
    relativePath,
  });
}

export async function openExternalUrl(url: string): Promise<void> {
  return invoke<void>('open_external_url', { url });
}

export async function setWindowAppearance(isDark: boolean): Promise<'mica' | 'solid'> {
  setSystemBarStyle(isDark);
  return 'solid';
}

export async function updatePreferences(patch: {
  theme?: 'auto' | 'light' | 'dark';
  zoom?: number;
  sidebarOpen?: boolean;
  sidebarWidth?: number;
  overwriteExisting?: boolean;
}): Promise<PersistedState> {
  return invoke<PersistedState>('update_preferences', { patch });
}

export async function setFileScroll(path: string, scrollTop: number): Promise<void> {
  return invoke<void>('set_file_scroll', { path, scrollTop });
}

export async function setFileDirection(
  path: string,
  direction: DirectionMode,
): Promise<PersistedState> {
  return invoke<PersistedState>('set_file_direction', { path, direction });
}

export async function removeRecentFile(path: string): Promise<PersistedState> {
  return invoke<PersistedState>('remove_recent_file', { path });
}

export async function clearRecentFiles(): Promise<PersistedState> {
  return invoke<PersistedState>('clear_recent_files');
}

// ==================== ANDROID SAF PICKERS ====================

export async function pickMarkdownFileDialog(): Promise<string | null> {
  const res = await callNativeAsync((reqId, b) => b.pickDocuments(reqId, 'open'));
  const paths = Array.isArray(res.paths) ? res.paths : [];
  return typeof paths[0] === 'string' ? paths[0] : null;
}

export async function pickConvertFilesDialog(): Promise<string[]> {
  const res = await callNativeAsync((reqId, b) => b.pickDocuments(reqId, 'convert-files'));
  const paths = Array.isArray(res.paths)
    ? res.paths.filter((p): p is string => typeof p === 'string')
    : [];
  return paths;
}

export async function pickConvertFolderDialog(): Promise<string[]> {
  const res = await callNativeAsync((reqId, b) => b.pickDocuments(reqId, 'convert-folder'));
  const paths = Array.isArray(res.paths)
    ? res.paths.filter((p): p is string => typeof p === 'string')
    : [];
  return paths;
}

export async function pickImageFileDialog(): Promise<string | null> {
  const res = await callNativeAsync((reqId, b) => b.pickDocuments(reqId, 'image'));
  return typeof res.path === 'string' ? res.path : null;
}

export async function setWindowTitle(title: string): Promise<void> {
  if (typeof document !== 'undefined') {
    document.title = title;
  }
}

export async function onConvertProgress(
  handler: (evt: ConvertProgressEvent) => void,
): Promise<UnlistenFn> {
  return listen<ConvertProgressEvent>('convert-progress', (event) => {
    handler(event.payload);
  });
}

export async function onConvertItem(
  handler: (evt: ConvertItemEvent) => void,
): Promise<UnlistenFn> {
  return listen<ConvertItemEvent>('convert-item', (event) => {
    handler(event.payload);
  });
}

export async function onConvertDone(
  handler: (evt: ConvertDoneEvent) => void,
): Promise<UnlistenFn> {
  return listen<ConvertDoneEvent>('convert-done', (event) => {
    handler(event.payload);
  });
}
