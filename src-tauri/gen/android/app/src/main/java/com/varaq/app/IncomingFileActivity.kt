package com.varaq.app

import android.app.Activity
import android.content.ClipData
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle

/**
 * Lightweight trampoline activity for ACTION_VIEW / ACTION_SEND / ACTION_SEND_MULTIPLE.
 * Forwards incoming files to MainActivity in Varaq's own separate Android task and finishes
 * immediately so caller tasks (such as Telegram) are never hijacked by Varaq.
 */
class IncomingFileActivity : Activity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val incoming = intent
        if (incoming != null && incoming.action != null) {
            val forward = Intent(this, MainActivity::class.java).apply {
                action = incoming.action
                val d = incoming.data
                val t = incoming.type
                if (d != null && t != null) {
                    setDataAndType(d, t)
                } else if (d != null) {
                    data = d
                } else if (t != null) {
                    type = t
                }
                incoming.extras?.let { putExtras(it) }

                // Forward ClipData (or synthesize one from all URIs) so Android transfers
                // temporary URI read/write permissions cleanly to MainActivity's task.
                if (incoming.clipData != null) {
                    clipData = incoming.clipData
                } else {
                    val uris = collectIncomingUris(incoming)
                    if (uris.isNotEmpty()) {
                        val clip = ClipData.newRawUri("varaq_incoming", uris[0])
                        for (i in 1 until uris.size) {
                            clip.addItem(ClipData.Item(uris[i]))
                        }
                        clipData = clip
                    }
                }

                addFlags(
                    Intent.FLAG_ACTIVITY_NEW_TASK or
                        Intent.FLAG_ACTIVITY_CLEAR_TOP or
                        Intent.FLAG_ACTIVITY_SINGLE_TOP or
                        Intent.FLAG_GRANT_READ_URI_PERMISSION
                )
                if ((incoming.flags and Intent.FLAG_GRANT_WRITE_URI_PERMISSION) != 0) {
                    addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
                }
            }

            try {
                startActivity(forward)
            } catch (_: Exception) {
            }
        }

        finish()
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            @Suppress("DEPRECATION")
            overridePendingTransition(0, 0)
        }
    }

    private fun collectIncomingUris(intent: Intent): List<Uri> {
        val out = mutableListOf<Uri>()
        intent.data?.let { out.add(it) }
        when (intent.action) {
            Intent.ACTION_SEND -> {
                val streamUri = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
                } else {
                    @Suppress("DEPRECATION")
                    intent.getParcelableExtra(Intent.EXTRA_STREAM)
                }
                if (streamUri != null && !out.contains(streamUri)) {
                    out.add(streamUri)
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
                    for (u in list) {
                        if (!out.contains(u)) out.add(u)
                    }
                }
            }
        }
        return out
    }
}
