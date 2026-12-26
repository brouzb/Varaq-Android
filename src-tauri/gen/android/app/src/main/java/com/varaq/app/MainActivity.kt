package com.varaq.app

import android.Manifest
import android.app.Activity
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.webkit.WebView
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import kotlin.math.max
import kotlin.math.roundToInt

class MainActivity : TauriActivity() {

    private lateinit var bridge: VaraqAndroidBridge
    private lateinit var safLauncher: ActivityResultLauncher<Intent>
    private var attachedWebView: WebView? = null

    private val cancelReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (intent?.action == ConversionForegroundService.ACTION_CANCEL_BROADCAST) {
                bridge.notifyConversionCancelRequested()
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        bridge = VaraqAndroidBridge(this)

        safLauncher = registerForActivityResult(
            ActivityResultContracts.StartActivityForResult()
        ) { result ->
            bridge.onSafActivityResult(result.resultCode == Activity.RESULT_OK, result.data)
        }

        super.onCreate(savedInstanceState)

        val filter = IntentFilter(ConversionForegroundService.ACTION_CANCEL_BROADCAST)
        ContextCompat.registerReceiver(
            this,
            cancelReceiver,
            filter,
            ContextCompat.RECEIVER_NOT_EXPORTED
        )

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                val wv = attachedWebView
                if (wv == null) {
                    moveTaskToBack(true)
                    return
                }
                wv.evaluateJavascript(
                    "(function(){ return window.__varaqHandleBack ? window.__varaqHandleBack() : 'exit'; })()"
                ) { raw ->
                    if (raw == null || !raw.contains("handled")) {
                        moveTaskToBack(true)
                    }
                }
            }
        })

        bridge.handleIncomingIntent(intent, isWarmStart = false)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        bridge.handleIncomingIntent(intent, isWarmStart = true)
    }

    override fun onWebViewCreate(webView: WebView) {
        super.onWebViewCreate(webView)
        attachedWebView = webView
        bridge.attachWebView(webView)

        ViewCompat.setOnApplyWindowInsetsListener(window.decorView) { _, insets ->
            dispatchInsets(insets)
            insets
        }
        refreshInsetsNow()
    }

    private fun dispatchInsets(insets: WindowInsetsCompat) {
        val density = resources.displayMetrics.density.coerceAtLeast(1f)
        val sysBars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
        val cutout = insets.getInsets(WindowInsetsCompat.Type.displayCutout())
        val ime = insets.getInsets(WindowInsetsCompat.Type.ime())

        val topPx = max(sysBars.top, cutout.top)
        val bottomPx = max(sysBars.bottom, cutout.bottom)
        val leftPx = max(sysBars.left, cutout.left)
        val rightPx = max(sysBars.right, cutout.right)
        val imeOnlyPx = (ime.bottom - bottomPx).coerceAtLeast(0)

        bridge.pushInsets(
            (topPx / density).roundToInt(),
            (bottomPx / density).roundToInt(),
            (leftPx / density).roundToInt(),
            (rightPx / density).roundToInt(),
            (imeOnlyPx / density).roundToInt()
        )
    }

    fun refreshInsetsNow() {
        val rootInsets = ViewCompat.getRootWindowInsets(window.decorView)
        if (rootInsets != null) {
            dispatchInsets(rootInsets)
        }
        ViewCompat.requestApplyInsets(window.decorView)
    }

    fun requestNotificationPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED
            ) {
                runOnUiThread {
                    requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1001)
                }
            }
        }
    }

    fun launchSafPicker(intent: Intent) {
        safLauncher.launch(intent)
    }

    override fun onDestroy() {
        try {
            unregisterReceiver(cancelReceiver)
        } catch (_: Exception) {
        }
        super.onDestroy()
    }
}
