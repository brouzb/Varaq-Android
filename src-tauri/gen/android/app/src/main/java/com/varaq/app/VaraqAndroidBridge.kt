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

class VaraqAndroidBridge(private val activity: MainActivity) {

    private var webView: WebView? = null
    private val ioExecutor = Executors.newSingleThreadExecutor()
    private val pendingEvents = mutableListOf<JSONObject>()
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

    fun emitNativeEvent(type: String, payload: JSONObject) {
        val envelope = JSONObject().apply {
            put("type", type)
            put("payload", payload)
        }
        val wv = webView
        if (wv == null) {
            synchronized(pendingEvents) {
                pendingEvents.add(envelope)
            }
            return
        }
        val jsArg = JSONObject.quote(envelope.toString())
        activity.runOnUiThread {
            wv.evaluateJavascript(
                "window.__varaqOnNativeEvent && window.__varaqOnNativeEvent(" + jsArg + ");",
                null
            )
        }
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
        emitNativeEvent("cancel-conversion", JSONObject())
    }

    fun handleIncomingIntent(intent: Intent?, isWarmStart: Boolean) {
        if (intent == null) return
        val action = intent.action ?: return
        val uris = mutableListOf<Uri>()

        when (action) {
            Intent.ACTION_VIEW -> {
                intent.data?.let { uris.add(it) }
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
                    val sharedText = intent.getStringExtra(Intent.EXTRA_TEXT)
                    if (!sharedText.isNullOrBlank()) {
                        val payload = JSONObject().apply {
                            put("text", sharedText)
                        }
                        if (isWarmStart && webView != null) {
                            emitNativeEvent("incoming-text", payload)
                        } else {
                            synchronized(pendingEvents) {
                                pendingEvents.add(JSONObject().apply {
                                    put("type", "incoming-text")
                                    put("payload", payload)
                                })
                            }
                        }
                        return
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
                }
            }
            else -> return
        }

        if (uris.isEmpty()) return

        ioExecutor.execute {
            val stagedPaths = JSONArray()
            for (u in uris) {
                val staged = stageUriToLocal(u, persistWriteUri = (action == Intent.ACTION_VIEW), subDirOverride = null)
                if (staged != null) {
                    stagedPaths.put(staged)
                }
            }
            if (stagedPaths.length() == 0) return@execute
            val payload = JSONObject().apply {
                put("paths", stagedPaths)
                put("action", action)
            }
            if (isWarmStart && webView != null) {
                emitNativeEvent("incoming-files", payload)
            } else {
                synchronized(pendingEvents) {
                    pendingEvents.add(JSONObject().apply {
                        put("type", "incoming-files")
                        put("payload", payload)
                    })
                }
            }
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
                        arrayOf("application/pdf", "application/epub+zip", "application/octet-stream")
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
        val intent = Intent(activity, ConversionForegroundService::class.java).apply {
            action = ConversionForegroundService.ACTION_STOP
        }
        try {
            activity.startService(intent)
        } catch (_: Exception) {
        }
    }

    @JavascriptInterface
    fun clearConvertInbox(): Int {
        val inbox = File(activity.cacheDir, "convert_inbox")
        if (!inbox.exists()) return 0
        var removed = 0
        try {
            inbox.listFiles()?.forEach { f ->
                if (f.isFile && f.delete()) {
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
                        if (displayName.lowercase().endsWith(".md") ||
                            displayName.lowercase().endsWith(".markdown") ||
                            displayName.lowercase().endsWith(".mdown")
                        ) {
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
                            stageUriToLocal(uri, persistWriteUri = false, subDirOverride = "library/assets")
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
                            val local = stageUriToLocal(u, persistWriteUri = persist, subDirOverride = null)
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
                    if (idx >= 0) return cursor.getString(idx)
                }
            }
        } catch (_: Exception) {
        }
        return uri.lastPathSegment
    }

    private fun sanitizeFileName(raw: String): String {
        val cleaned = raw.replace(Regex("[/\\\\:*?\"<>|]"), "_").trim()
        return if (cleaned.isEmpty()) "document" else cleaned
    }

    private fun ensureExtension(name: String, mime: String?): String {
        val lower = name.lowercase()
        val hasKnownExt = lower.endsWith(".md") || lower.endsWith(".markdown") ||
            lower.endsWith(".mdown") || lower.endsWith(".pdf") || lower.endsWith(".epub") ||
            lower.endsWith(".png") || lower.endsWith(".jpg") || lower.endsWith(".jpeg") ||
            lower.endsWith(".webp") || lower.endsWith(".gif") || lower.endsWith(".bmp")
        if (hasKnownExt) return name
        return when (mime?.lowercase()) {
            "application/pdf" -> name + ".pdf"
            "application/epub+zip" -> name + ".epub"
            "text/markdown", "text/x-markdown", "text/plain" -> name + ".md"
            "image/png" -> name + ".png"
            "image/jpeg" -> name + ".jpg"
            "image/webp" -> name + ".webp"
            else -> name
        }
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

    private fun stageUriToLocal(uri: Uri, persistWriteUri: Boolean, subDirOverride: String?): String? {
        if (persistWriteUri) {
            tryPersistPermission(uri, write = true)
        }
        val mime = try {
            activity.contentResolver.getType(uri)
        } catch (_: Exception) {
            null
        }
        val rawName = queryDisplayName(uri) ?: "document"
        val fileName = ensureExtension(sanitizeFileName(rawName), mime)
        val lower = fileName.lowercase()
        val uriStr = uri.toString()

        val isConvertible = subDirOverride == null && (lower.endsWith(".pdf") || lower.endsWith(".epub"))
        val targetDir = if (subDirOverride != null) {
            File(activity.filesDir, subDirOverride)
        } else if (isConvertible) {
            File(activity.cacheDir, "convert_inbox")
        } else {
            File(activity.filesDir, "library")
        }
        if (!targetDir.exists()) targetDir.mkdirs()

        // Reuse existing local copy ONLY when it maps to the exact same source URI;
        // otherwise allocate a unique filename so existing notes/documents are never silently overwritten.
        val targetFile = if (isConvertible) {
            allocateUniqueFile(targetDir, fileName)
        } else {
            findExistingMappedFile(uriStr, targetDir) ?: allocateUniqueFile(targetDir, fileName)
        }

        val tmpFile = File(targetDir, "." + targetFile.name + ".tmp")
        val copied = activity.contentResolver.openInputStream(uri)?.use { input ->
            FileOutputStream(tmpFile).use { output ->
                input.copyTo(output)
            }
            true
        } ?: false
        if (!copied) {
            tmpFile.delete()
            return null
        }
        if (targetFile.exists()) targetFile.delete()
        if (!tmpFile.renameTo(targetFile)) {
            tmpFile.copyTo(targetFile, overwrite = true)
            tmpFile.delete()
        }

        if (persistWriteUri && (lower.endsWith(".md") || lower.endsWith(".markdown") || lower.endsWith(".mdown"))) {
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
                            val staged = stageUriToLocal(docUri, persistWriteUri = false, subDirOverride = null)
                            if (staged != null) out.put(staged)
                        }
                    }
                }
            }
        } catch (_: Exception) {
        }
    }
}
