package com.varaq.app

import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.print.PrintAttributes
import android.print.PrintManager
import android.provider.DocumentsContract
import android.provider.OpenableColumns
import android.view.HapticFeedbackConstants
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.view.WindowInsetsControllerCompat
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.util.concurrent.Executors
import java.util.zip.ZipFile

class VaraqAndroidBridge(private val activity: MainActivity) {

    private var webView: WebView? = null
    private val ioExecutor = Executors.newSingleThreadExecutor()
    private val pendingEvents = mutableListOf<JSONObject>()
    @Volatile
    private var jsReady: Boolean = false
    private val uriPrefs by lazy {
        activity.getSharedPreferences("varaq_uri_map", Context.MODE_PRIVATE)
    }

    private var activeReqId: String? = null
    private var activeReqKind: String? = null
    private var pendingSaveSourcePath: String? = null
    @Volatile
    private var lastInsetsJson: String = "{\"top\":0,\"bottom\":0,\"left\":0,\"right\":0,\"ime\":0}"

    fun attachWebView(wv: WebView) {
        this.webView = wv
        wv.addJavascriptInterface(this, "VaraqAndroid")
    }

    private fun dispatchOrQueueEvent(type: String, payload: JSONObject) {
        val envelope = JSONObject().apply {
            put("type", type)
            put("payload", payload)
        }
        val shouldEmitNow: Boolean
        synchronized(pendingEvents) {
            if (jsReady && webView != null) {
                shouldEmitNow = true
            } else {
                pendingEvents.add(envelope)
                shouldEmitNow = false
            }
        }
        if (shouldEmitNow) {
            emitEnvelope(envelope)
        }
    }

    private fun emitEnvelope(envelope: JSONObject) {
        val wv = webView ?: return
        val jsArg = JSONObject.quote(envelope.toString())
        activity.runOnUiThread {
            wv.evaluateJavascript(
                "window.__varaqOnNativeEvent && window.__varaqOnNativeEvent(" + jsArg + ");",
                null
            )
        }
    }

    fun emitNativeEvent(type: String, payload: JSONObject) {
        val envelope = JSONObject().apply {
            put("type", type)
            put("payload", payload)
        }
        if (webView == null) {
            synchronized(pendingEvents) {
                pendingEvents.add(envelope)
            }
            return
        }
        emitEnvelope(envelope)
    }

    fun resolveJsCallback(reqId: String, result: JSONObject) {
        val envelope = JSONObject().apply {
            put("reqId", reqId)
            put("result", result)
        }
        val jsArg = JSONObject.quote(envelope.toString())
        activity.runOnUiThread {
            webView?.evaluateJavascript(
                "window.__varaqOnNativeCallback && window.__varaqOnNativeCallback(" + jsArg + ");",
                null
            )
        }
    }

    fun pushInsets(topDp: Int, bottomDp: Int, leftDp: Int, rightDp: Int, imeDp: Int) {
        val payload = JSONObject().apply {
            put("top", topDp)
            put("bottom", bottomDp)
            put("left", leftDp)
            put("right", rightDp)
            put("ime", imeDp)
        }
        lastInsetsJson = payload.toString()
        emitNativeEvent("insets", payload)
    }

    fun notifyConversionCancelRequested() {
        dispatchOrQueueEvent("cancel-conversion", JSONObject())
    }

    fun handleIncomingIntent(intent: Intent?, isWarmStart: Boolean) {
        if (intent == null) return
        val action = intent.action ?: return
        val intentMime = intent.type
        val uris = mutableListOf<Uri>()

        when (action) {
            Intent.ACTION_VIEW -> {
                intent.data?.let { uris.add(it) }
                if (uris.isEmpty()) {
                    val clip = intent.clipData
                    if (clip != null) {
                        for (i in 0 until clip.itemCount) {
                            clip.getItemAt(i).uri?.let { uris.add(it) }
                        }
                    }
                }
            }
            Intent.ACTION_SEND -> {
                val streamUri = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
                } else {
                    @Suppress("DEPRECATION")
                    intent.getParcelableExtra(Intent.EXTRA_STREAM)
                }
                if (streamUri != null) {
                    uris.add(streamUri)
                } else {
                    val clip = intent.clipData
                    if (clip != null && clip.itemCount > 0 && clip.getItemAt(0).uri != null) {
                        clip.getItemAt(0).uri?.let { uris.add(it) }
                    } else {
                        val sharedText = intent.getStringExtra(Intent.EXTRA_TEXT)
                        if (!sharedText.isNullOrBlank()) {
                            val payload = JSONObject().apply {
                                put("text", sharedText)
                            }
                            dispatchOrQueueEvent("incoming-text", payload)
                            return
                        }
                    }
                }
            }
            Intent.ACTION_SEND_MULTIPLE -> {
                val list = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM, Uri::class.java)
                } else {
                    @Suppress("DEPRECATION")
                    intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM)
                }
                if (list != null) {
                    uris.addAll(list)
                } else {
                    val clip = intent.clipData
                    if (clip != null) {
                        for (i in 0 until clip.itemCount) {
                            clip.getItemAt(i).uri?.let { uris.add(it) }
                        }
                    }
                }
            }
            else -> return
        }

        if (uris.isEmpty()) return

        ioExecutor.execute {
            val stagedPaths = JSONArray()
            for (u in uris) {
                val staged = stageUriToLocal(
                    uri = u,
                    persistWriteUri = (action == Intent.ACTION_VIEW),
                    subDirOverride = null,
                    hintMime = intentMime
                )
                if (staged != null) {
                    stagedPaths.put(staged)
                }
            }
            if (stagedPaths.length() == 0) return@execute
            val payload = JSONObject().apply {
                put("paths", stagedPaths)
                put("action", action)
            }
            dispatchOrQueueEvent("incoming-files", payload)
        }
    }

    // ==================== JS-EXPOSED METHODS ====================

    @JavascriptInterface
    fun isAndroidNative(): Boolean = true

    @JavascriptInterface
    fun getCurrentInsets(): String = lastInsetsJson

    @JavascriptInterface
    fun requestInsetsRefresh() {
        activity.runOnUiThread {
            activity.refreshInsetsNow()
        }
    }

    @JavascriptInterface
    fun exitApp() {
        activity.runOnUiThread {
            activity.finishAndRemoveTask()
        }
    }

    @JavascriptInterface
    fun consumePendingEvents(): String {
        val arr = JSONArray()
        synchronized(pendingEvents) {
            jsReady = true
            for (evt in pendingEvents) {
                arr.put(evt)
            }
            pendingEvents.clear()
        }
        return arr.toString()
    }

    @JavascriptInterface
    fun setSystemBarStyle(isDark: Boolean) {
        activity.runOnUiThread {
            val controller = WindowInsetsControllerCompat(activity.window, activity.window.decorView)
            controller.isAppearanceLightStatusBars = !isDark
            controller.isAppearanceLightNavigationBars = !isDark
        }
    }

    @JavascriptInterface
    fun haptic(kind: String) {
        activity.runOnUiThread {
            val view = webView ?: activity.window.decorView
            val code = when (kind) {
                "confirm" -> HapticFeedbackConstants.CONFIRM
                "longPress" -> HapticFeedbackConstants.LONG_PRESS
                else -> HapticFeedbackConstants.KEYBOARD_TAP
            }
            view.performHapticFeedback(code)
        }
    }

    @JavascriptInterface
    fun pickDocuments(reqId: String, mode: String) {
        activity.runOnUiThread {
            activeReqId = reqId
            activeReqKind = mode

            val intent = when (mode) {
                "convert-folder" -> Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).apply {
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }
                "image" -> Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = "image/*"
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }
                "convert-files" -> Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = "*/*"
                    putExtra(
                        Intent.EXTRA_MIME_TYPES,
                        arrayOf(
                            "application/pdf",
                            "application/epub+zip",
                            "application/epub",
                            "application/octet-stream"
                        )
                    )
                    putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }
                else -> Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = "*/*"
                    putExtra(
                        Intent.EXTRA_MIME_TYPES,
                        arrayOf(
                            "text/markdown",
                            "text/x-markdown",
                            "text/plain",
                            "application/pdf",
                            "application/epub+zip",
                            "application/epub",
                            "application/octet-stream"
                        )
                    )
                    addFlags(
                        Intent.FLAG_GRANT_READ_URI_PERMISSION or
                            Intent.FLAG_GRANT_WRITE_URI_PERMISSION or
                            Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
                    )
                }
            }

            try {
                activity.launchSafPicker(intent)
            } catch (e: Exception) {
                resolveJsCallback(reqId, JSONObject().apply {
                    put("ok", false)
                    put("error", e.message ?: "Could not open file picker")
                })
                activeReqId = null
                activeReqKind = null
            }
        }
    }

    @JavascriptInterface
    fun createDocument(reqId: String, suggestedName: String, mimeType: String, sourceLocalPath: String) {
        activity.runOnUiThread {
            activeReqId = reqId
            activeReqKind = "create-doc"
            pendingSaveSourcePath = sourceLocalPath

            val intent = Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
                addCategory(Intent.CATEGORY_OPENABLE)
                type = mimeType
                putExtra(Intent.EXTRA_TITLE, suggestedName)
                addFlags(
                    Intent.FLAG_GRANT_READ_URI_PERMISSION or
                        Intent.FLAG_GRANT_WRITE_URI_PERMISSION or
                        Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
                )
            }
            try {
                activity.launchSafPicker(intent)
            } catch (e: Exception) {
                resolveJsCallback(reqId, JSONObject().apply {
                    put("ok", false)
                    put("error", e.message ?: "Could not open Save As dialog")
                })
                activeReqId = null
                activeReqKind = null
                pendingSaveSourcePath = null
            }
        }
    }

    @JavascriptInterface
    fun syncWriteBackToUri(localPath: String): Boolean {
        val uriStr = uriPrefs.getString(localPath, null) ?: return false
        return try {
            val uri = Uri.parse(uriStr)
            val src = File(localPath)
            if (!src.isFile) return false
            activity.contentResolver.openOutputStream(uri, "wt")?.use { out ->
                FileInputStream(src).use { inp -> inp.copyTo(out) }
            } ?: return false
            true
        } catch (_: Exception) {
            false
        }
    }

    @JavascriptInterface
    fun hasExternalUriMapping(localPath: String): Boolean {
        return uriPrefs.contains(localPath)
    }

    @JavascriptInterface
    fun shareFile(localPath: String, mimeType: String): Boolean {
        return try {
            val file = File(localPath)
            if (!file.isFile) return false
            val authority = activity.packageName + ".fileprovider"
            val contentUri = FileProvider.getUriForFile(activity, authority, file)
            val shareIntent = Intent(Intent.ACTION_SEND).apply {
                type = mimeType
                putExtra(Intent.EXTRA_STREAM, contentUri)
                putExtra(Intent.EXTRA_SUBJECT, file.name)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            val chooser = Intent.createChooser(shareIntent, file.name)
            activity.runOnUiThread {
                activity.startActivity(chooser)
            }
            true
        } catch (_: Exception) {
            false
        }
    }

    @JavascriptInterface
    fun printCurrentDocument(jobName: String): Boolean {
        val wv = webView ?: return false
        activity.runOnUiThread {
            try {
                val printManager = activity.getSystemService(Context.PRINT_SERVICE) as PrintManager
                val safeName = if (jobName.isBlank()) "Varaq Document" else jobName
                val adapter = wv.createPrintDocumentAdapter(safeName)
                printManager.print(safeName, adapter, PrintAttributes.Builder().build())
            } catch (_: Exception) {
            }
        }
        return true
    }

    @JavascriptInterface
    fun startConversionNotification(total: Int) {
        MainActivity.isConversionActive = true
        activity.requestNotificationPermissionIfNeeded()
        val intent = Intent(activity, ConversionForegroundService::class.java).apply {
            action = ConversionForegroundService.ACTION_START
            putExtra(ConversionForegroundService.EXTRA_CURRENT, 0)
            putExtra(ConversionForegroundService.EXTRA_TOTAL, total)
            putExtra(ConversionForegroundService.EXTRA_FILE, "")
        }
        try {
            ContextCompat.startForegroundService(activity, intent)
        } catch (_: Exception) {
        }
    }

    @JavascriptInterface
    fun updateConversionNotification(current: Int, total: Int, fileName: String) {
        val intent = Intent(activity, ConversionForegroundService::class.java).apply {
            action = ConversionForegroundService.ACTION_UPDATE
            putExtra(ConversionForegroundService.EXTRA_CURRENT, current)
            putExtra(ConversionForegroundService.EXTRA_TOTAL, total)
            putExtra(ConversionForegroundService.EXTRA_FILE, fileName)
        }
        try {
            activity.startService(intent)
        } catch (_: Exception) {
        }
    }

    @JavascriptInterface
    fun stopConversionNotification() {
        MainActivity.isConversionActive = false
        val intent = Intent(activity, ConversionForegroundService::class.java).apply {
            action = ConversionForegroundService.ACTION_STOP
        }
        try {
            activity.startService(intent)
        } catch (_: Exception) {
        }
        if (MainActivity.activeActivityCount <= 0) {
            MainActivity.scheduleProcessCleanupIfDetached()
        }
    }

    @JavascriptInterface
    fun clearConvertInbox(): Int {
        val inbox = File(activity.cacheDir, "convert_inbox")
        if (!inbox.exists()) return 0
        var removed = 0
        try {
            inbox.listFiles()?.forEach { f ->
                if (f.deleteRecursively()) {
                    removed += 1
                }
            }
        } catch (_: Exception) {
        }
        return removed
    }

    // ==================== ACTIVITY RESULT HANDLER ====================

    fun onSafActivityResult(ok: Boolean, data: Intent?) {
        val reqId = activeReqId ?: return
        val kind = activeReqKind ?: "open"
        val saveSrc = pendingSaveSourcePath
        activeReqId = null
        activeReqKind = null
        pendingSaveSourcePath = null

        if (!ok || data == null) {
            resolveJsCallback(reqId, JSONObject().apply {
                put("ok", false)
                put("cancelled", true)
            })
            return
        }

        ioExecutor.execute {
            try {
                when (kind) {
                    "create-doc" -> {
                        val targetUri = data.data
                        if (targetUri == null || saveSrc.isNullOrBlank()) {
                            resolveJsCallback(reqId, JSONObject().apply {
                                put("ok", false)
                                put("error", "No destination selected")
                            })
                            return@execute
                        }
                        tryPersistPermission(targetUri, write = true)
                        val srcFile = File(saveSrc)
                        activity.contentResolver.openOutputStream(targetUri, "wt")?.use { out ->
                            FileInputStream(srcFile).use { inp -> inp.copyTo(out) }
                        }
                        val displayName = queryDisplayName(targetUri) ?: srcFile.name
                        if (isEditableTextExt(displayName.lowercase())) {
                            uriPrefs.edit().putString(saveSrc, targetUri.toString()).apply()
                        }
                        resolveJsCallback(reqId, JSONObject().apply {
                            put("ok", true)
                            put("name", displayName)
                            put("uri", targetUri.toString())
                        })
                    }
                    "convert-folder" -> {
                        val treeUri = data.data
                        val staged = JSONArray()
                        if (treeUri != null) {
                            val docId = DocumentsContract.getTreeDocumentId(treeUri)
                            collectConvertibleFromTree(treeUri, docId, staged, 0)
                        }
                        resolveJsCallback(reqId, JSONObject().apply {
                            put("ok", true)
                            put("paths", staged)
                        })
                    }
                    "image" -> {
                        val uri = data.data
                        val path = if (uri != null) {
                            stageUriToLocal(uri, persistWriteUri = false, subDirOverride = "library/assets", hintMime = "image/*")
                        } else null
                        resolveJsCallback(reqId, JSONObject().apply {
                            put("ok", path != null)
                            if (path != null) put("path", path)
                        })
                    }
                    else -> {
                        val uris = extractUrisFromResult(data)
                        val paths = JSONArray()
                        val persist = (kind == "open")
                        for (u in uris) {
                            val local = stageUriToLocal(u, persistWriteUri = persist, subDirOverride = null, hintMime = null)
                            if (local != null) {
                                paths.put(local)
                            }
                        }
                        resolveJsCallback(reqId, JSONObject().apply {
                            put("ok", paths.length() > 0)
                            put("paths", paths)
                        })
                    }
                }
            } catch (e: Exception) {
                resolveJsCallback(reqId, JSONObject().apply {
                    put("ok", false)
                    put("error", e.message ?: "File operation failed")
                })
            }
        }
    }

    // ==================== INTERNAL SAF HELPERS ====================

    private fun isEditableTextExt(lower: String): Boolean {
        return lower.endsWith(".md") || lower.endsWith(".markdown") ||
            lower.endsWith(".mdown") || lower.endsWith(".txt")
    }

    private fun extractUrisFromResult(data: Intent): List<Uri> {
        val out = mutableListOf<Uri>()
        val clip: ClipData? = data.clipData
        if (clip != null) {
            for (i in 0 until clip.itemCount) {
                clip.getItemAt(i).uri?.let { out.add(it) }
            }
        } else {
            data.data?.let { out.add(it) }
        }
        return out
    }

    private fun tryPersistPermission(uri: Uri, write: Boolean) {
        try {
            var flags = Intent.FLAG_GRANT_READ_URI_PERMISSION
            if (write) flags = flags or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
            activity.contentResolver.takePersistableUriPermission(uri, flags)
        } catch (_: Exception) {
            try {
                activity.contentResolver.takePersistableUriPermission(
                    uri,
                    Intent.FLAG_GRANT_READ_URI_PERMISSION
                )
            } catch (_: Exception) {
            }
        }
    }

    private fun queryDisplayName(uri: Uri): String? {
        if (uri.scheme == "file") {
            return uri.lastPathSegment
        }
        try {
            activity.contentResolver.query(
                uri,
                arrayOf(OpenableColumns.DISPLAY_NAME),
                null,
                null,
                null
            )?.use { cursor ->
                if (cursor.moveToFirst()) {
                    val idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                    if (idx >= 0) {
                        val name = cursor.getString(idx)
                        if (!name.isNullOrBlank()) return name
                    }
                }
            }
        } catch (_: Exception) {
        }
        val seg = uri.lastPathSegment ?: return null
        val slash = seg.lastIndexOf('/')
        return if (slash >= 0 && slash + 1 < seg.length) seg.substring(slash + 1) else seg
    }

    private fun sanitizeFileName(raw: String): String {
        val cleaned = raw.replace(Regex("[/\\\\:*?\"<>|]"), "_").trim()
        return if (cleaned.isEmpty()) "document" else cleaned
    }

    private fun hasKnownExtension(lower: String): Boolean {
        return lower.endsWith(".md") || lower.endsWith(".markdown") ||
            lower.endsWith(".mdown") || lower.endsWith(".txt") ||
            lower.endsWith(".pdf") || lower.endsWith(".epub") ||
            lower.endsWith(".png") || lower.endsWith(".jpg") || lower.endsWith(".jpeg") ||
            lower.endsWith(".webp") || lower.endsWith(".gif") || lower.endsWith(".bmp")
    }

    private fun ensureExtensionFromMime(name: String, mime: String?): String {
        val lower = name.lowercase()
        if (hasKnownExtension(lower)) return name
        return when (mime?.lowercase()?.substringBefore(';')?.trim()) {
            "application/pdf" -> name + ".pdf"
            "application/epub+zip", "application/epub" -> name + ".epub"
            "text/markdown", "text/x-markdown" -> name + ".md"
            "text/plain" -> name + ".txt"
            "image/png" -> name + ".png"
            "image/jpeg" -> name + ".jpg"
            "image/webp" -> name + ".webp"
            else -> name
        }
    }

    private fun sniffExtensionFromFile(file: File): String? {
        try {
            val head = ByteArray(1024)
            val n = FileInputStream(file).use { it.read(head) }
            if (n <= 0) return null
            // Check for %PDF- header anywhere in first 1024 bytes
            val headStr = String(head, 0, n, Charsets.ISO_8859_1)
            if (headStr.contains("%PDF-")) return ".pdf"
            // Check for ZIP signature (PK\x03\x04) -> verify EPUB container
            if (n >= 4 && head[0] == 0x50.toByte() && head[1] == 0x4B.toByte() && head[2] == 0x03.toByte() && head[3] == 0x04.toByte()) {
                try {
                    ZipFile(file).use { zf ->
                        val mt = zf.getEntry("mimetype")
                        if (mt != null) {
                            val txt = zf.getInputStream(mt).bufferedReader().use { it.readText() }
                            if (txt.contains("epub", ignoreCase = true)) return ".epub"
                        }
                        if (zf.getEntry("META-INF/container.xml") != null) return ".epub"
                    }
                } catch (_: Exception) {
                }
            }
            // Otherwise if mostly printable UTF-8 text (no NUL bytes), treat as .txt
            var hasNul = false
            for (i in 0 until n) {
                if (head[i] == 0.toByte()) {
                    hasNul = true
                    break
                }
            }
            if (!hasNul) return ".txt"
        } catch (_: Exception) {
        }
        return null
    }

    private fun findExistingMappedFile(uriStr: String, targetDir: File): File? {
        for ((pathKey, mappedVal) in uriPrefs.all) {
            if (mappedVal == uriStr) {
                val f = File(pathKey)
                if (f.parentFile?.absolutePath == targetDir.absolutePath && f.isFile) {
                    return f
                }
            }
        }
        return null
    }

    private fun allocateUniqueFile(targetDir: File, fileName: String): File {
        val initial = File(targetDir, fileName)
        if (!initial.exists()) return initial
        val dot = fileName.lastIndexOf('.')
        val stem = if (dot > 0) fileName.substring(0, dot) else fileName
        val ext = if (dot > 0) fileName.substring(dot) else ""
        var idx = 2
        while (idx < 1000) {
            val cand = File(targetDir, stem + " (" + idx + ")" + ext)
            if (!cand.exists()) return cand
            idx += 1
        }
        return File(targetDir, stem + "_" + System.currentTimeMillis() + ext)
    }

    private fun stageUriToLocal(
        uri: Uri,
        persistWriteUri: Boolean,
        subDirOverride: String?,
        hintMime: String?
    ): String? {
        if (persistWriteUri) {
            tryPersistPermission(uri, write = true)
        }
        val resolvedMime = try {
            activity.contentResolver.getType(uri)
        } catch (_: Exception) {
            null
        }
        val effectiveMime = when {
            !resolvedMime.isNullOrBlank() && resolvedMime != "application/octet-stream" && resolvedMime != "*/*" -> resolvedMime
            !hintMime.isNullOrBlank() && hintMime != "application/octet-stream" && hintMime != "*/*" -> hintMime
            else -> resolvedMime ?: hintMime
        }

        val rawName = queryDisplayName(uri) ?: "document"
        var fileName = ensureExtensionFromMime(sanitizeFileName(rawName), effectiveMime)
        val uriStr = uri.toString()

        // First copy to a temporary staging file so we can sniff magic bytes if extension is missing/unknown
        val tmpDir = File(activity.cacheDir, "stage_tmp")
        if (!tmpDir.exists()) tmpDir.mkdirs()
        val tmpFile = File(tmpDir, "stage_" + System.nanoTime() + ".tmp")

        val copied = try {
            activity.contentResolver.openInputStream(uri)?.use { input ->
                FileOutputStream(tmpFile).use { output ->
                    input.copyTo(output)
                }
                true
            } ?: false
        } catch (_: Exception) {
            false
        }
        if (!copied || !tmpFile.isFile || tmpFile.length() == 0L) {
            tmpFile.delete()
            return null
        }

        if (subDirOverride == null && !hasKnownExtension(fileName.lowercase())) {
            val sniffed = sniffExtensionFromFile(tmpFile)
            if (sniffed != null) {
                fileName += sniffed
            }
        }

        val lower = fileName.lowercase()
        val isConvertible = subDirOverride == null && (lower.endsWith(".pdf") || lower.endsWith(".epub"))

        val targetFile: File = if (subDirOverride != null) {
            val targetDir = File(activity.filesDir, subDirOverride)
            if (!targetDir.exists()) targetDir.mkdirs()
            allocateUniqueFile(targetDir, fileName)
        } else if (isConvertible) {
            // Preserve exact original filename inside a unique run subfolder so converted library/<name>.md
            // stays stable across reopens (keeping per-file reading scroll memory intact!)
            val runDir = File(File(activity.cacheDir, "convert_inbox"), "job_" + System.nanoTime())
            runDir.mkdirs()
            File(runDir, fileName)
        } else {
            val targetDir = File(activity.filesDir, "library")
            if (!targetDir.exists()) targetDir.mkdirs()
            findExistingMappedFile(uriStr, targetDir) ?: allocateUniqueFile(targetDir, fileName)
        }

        if (targetFile.exists()) targetFile.delete()
        if (!tmpFile.renameTo(targetFile)) {
            try {
                tmpFile.copyTo(targetFile, overwrite = true)
            } finally {
                tmpFile.delete()
            }
        }

        if (persistWriteUri && isEditableTextExt(lower)) {
            uriPrefs.edit().putString(targetFile.absolutePath, uriStr).apply()
        }
        return targetFile.absolutePath
    }

    private fun collectConvertibleFromTree(treeUri: Uri, parentDocId: String, out: JSONArray, depth: Int) {
        if (depth > 5) return
        val childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, parentDocId)
        val projection = arrayOf(
            DocumentsContract.Document.COLUMN_DOCUMENT_ID,
            DocumentsContract.Document.COLUMN_DISPLAY_NAME,
            DocumentsContract.Document.COLUMN_MIME_TYPE
        )
        try {
            activity.contentResolver.query(childrenUri, projection, null, null, null)?.use { c ->
                while (c.moveToNext()) {
                    val docId = c.getString(0) ?: continue
                    val name = c.getString(1) ?: continue
                    val mime = c.getString(2) ?: ""
                    if (mime == DocumentsContract.Document.MIME_TYPE_DIR) {
                        collectConvertibleFromTree(treeUri, docId, out, depth + 1)
                    } else {
                        val lower = name.lowercase()
                        if (lower.endsWith(".pdf") || lower.endsWith(".epub")) {
                            val docUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, docId)
                            val staged = stageUriToLocal(docUri, persistWriteUri = false, subDirOverride = null, hintMime = mime)
                            if (staged != null) out.put(staged)
                        }
                    }
                }
            }
        } catch (_: Exception) {
        }
    }
}
