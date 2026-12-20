package com.serg4.player

import android.annotation.SuppressLint
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.ServiceConnection
import android.graphics.Bitmap
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.IBinder
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.media3.ui.PlayerView
import androidx.webkit.WebViewAssetLoader
import org.json.JSONObject
import org.videolan.libvlc.util.VLCVideoLayout

class MainActivity : AppCompatActivity() {
    private lateinit var rootLayout: FrameLayout
    private lateinit var playerView: PlayerView
    private lateinit var vlcVideoLayout: VLCVideoLayout
    private lateinit var webView: WebView
    private lateinit var nativePlayer: NativePlayerController
    private var engineService: LocalEngineService? = null
    private var serviceBound = false
    private val serviceLock = Object()
    private var secondaryClickActive = false
    private var lastMouseBackAtMs = 0L
    private var pendingDeepLink: String? = null
    private var webPageLoaded = false

    private val connection = object : ServiceConnection {
        override fun onServiceConnected(name: ComponentName?, service: IBinder?) {
            val binder = service as? LocalEngineService.LocalBinder
            synchronized(serviceLock) {
                engineService = binder?.getService()
                serviceBound = true
                serviceLock.notifyAll()
            }
        }

        override fun onServiceDisconnected(name: ComponentName?) {
            synchronized(serviceLock) {
                engineService = null
                serviceBound = false
            }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        pendingDeepLink = resolveDeepLink(intent)

        EngineHostHolder.ensureStarted(applicationContext)
        val serviceIntent = Intent(this, LocalEngineService::class.java)
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                startForegroundService(serviceIntent)
            } else {
                startService(serviceIntent)
            }
        } catch (_: Throwable) {
            try {
                startService(serviceIntent)
            } catch (_: Throwable) {
            }
        }
        try {
            bindService(serviceIntent, connection, Context.BIND_AUTO_CREATE)
        } catch (_: Throwable) {
        }

        playerView = PlayerView(this).apply {
            visibility = View.GONE
            isFocusable = false
            isFocusableInTouchMode = false
        }

        vlcVideoLayout = VLCVideoLayout(this).apply {
            visibility = View.GONE
            isFocusable = false
            isFocusableInTouchMode = false
        }

        webView = WebView(this).apply {
            setBackgroundColor(Color.BLACK)
            isFocusable = true
            isFocusableInTouchMode = true
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                databaseEnabled = true
                allowFileAccess = true
                allowContentAccess = true
                mediaPlaybackRequiresUserGesture = false
                mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
                useWideViewPort = true
                loadWithOverviewMode = true
            }
        }

        val assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        webView.webChromeClient = object : WebChromeClient() {
            override fun getDefaultVideoPoster(): Bitmap {
                return Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888)
            }
        }
        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView,
                request: WebResourceRequest
            ): WebResourceResponse? {
                return assetLoader.shouldInterceptRequest(request.url)
            }

            @Deprecated("Deprecated in Java")
            override fun shouldOverrideUrlLoading(view: WebView, url: String): Boolean {
                if (url.startsWith("https://appassets.androidplatform.net/")) return false
                openUrlExternally(url)
                return true
            }

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val url = request.url.toString()
                if (url.startsWith("https://appassets.androidplatform.net/")) return false
                openUrlExternally(url)
                return true
            }

            override fun onPageFinished(view: WebView, url: String) {
                if (!url.startsWith("https://appassets.androidplatform.net/")) return
                webPageLoaded = true
                // A cold-start deep link is taken by the web app through
                // takePendingDeepLink() once its handler is registered.
                // Ask the web app for a fresh favorites/history snapshot; it
                // comes back through AndroidHost.updateTvChannels().
                webView.post {
                    webView.evaluateJavascript(
                        "window.__aspTvChannels && window.__aspTvChannels.refresh && window.__aspTvChannels.refresh();",
                        null,
                    )
                }
            }
        }

        rootLayout = FrameLayout(this).apply {
            setBackgroundColor(Color.BLACK)
            addView(
                playerView,
                FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.MATCH_PARENT,
                    FrameLayout.LayoutParams.MATCH_PARENT
                )
            )
            addView(
                vlcVideoLayout,
                FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.MATCH_PARENT,
                    FrameLayout.LayoutParams.MATCH_PARENT
                )
            )
            addView(
                webView,
                FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.MATCH_PARENT,
                    FrameLayout.LayoutParams.MATCH_PARENT
                )
            )
        }

        nativePlayer = NativePlayerController(this, playerView, vlcVideoLayout) { eventJson ->
            dispatchPlayerEvent(eventJson)
        }

        webView.addJavascriptInterface(AndroidHostBridge(), "AndroidHost")
        setContentView(rootLayout)
        enableImmersiveMode()
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                dispatchSyntheticKey("keydown", 27)
            }
        })
        webView.loadUrl("https://appassets.androidplatform.net/assets/www/index.html")
        webView.requestFocus()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        val link = resolveDeepLink(intent)
        if (link != null) {
            pendingDeepLink = link
            dispatchPendingDeepLink()
        }
    }

    override fun onResume() {
        super.onResume()
        enableImmersiveMode()
        webView.onResume()
        if (::nativePlayer.isInitialized) {
            nativePlayer.onActivityResume()
        }
    }

    override fun onPause() {
        if (::nativePlayer.isInitialized) {
            nativePlayer.onActivityPause()
        }
        webView.onPause()
        super.onPause()
    }

    override fun onDestroy() {
        if (::nativePlayer.isInitialized) {
            nativePlayer.destroy()
        }
        if (serviceBound) {
            try {
                unbindService(connection)
            } catch (_: Throwable) {
            }
            serviceBound = false
        }
        webView.destroy()
        super.onDestroy()
    }

    private fun handleMouseBackEvent(ev: MotionEvent): Boolean {
        val backMask = MotionEvent.BUTTON_SECONDARY or MotionEvent.BUTTON_BACK
        val isBackButtonPress =
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.M &&
                ev.actionMasked == MotionEvent.ACTION_BUTTON_PRESS &&
                (ev.actionButton == MotionEvent.BUTTON_SECONDARY || ev.actionButton == MotionEvent.BUTTON_BACK)
        val isSecondaryDown =
            (ev.actionMasked == MotionEvent.ACTION_DOWN || ev.actionMasked == MotionEvent.ACTION_POINTER_DOWN) &&
                (ev.buttonState and backMask) != 0

        if (isSecondaryDown || isBackButtonPress) {
            secondaryClickActive = true
            val now = System.currentTimeMillis()
            if (now - lastMouseBackAtMs >= 120L) {
                lastMouseBackAtMs = now
                dispatchSyntheticKey("keydown", 27)
            }
            return true
        }

        if (secondaryClickActive) {
            val isButtonRelease =
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.M &&
                    ev.actionMasked == MotionEvent.ACTION_BUTTON_RELEASE &&
                    (ev.actionButton == MotionEvent.BUTTON_SECONDARY || ev.actionButton == MotionEvent.BUTTON_BACK)
            if (
                ev.actionMasked == MotionEvent.ACTION_UP ||
                ev.actionMasked == MotionEvent.ACTION_CANCEL ||
                ev.actionMasked == MotionEvent.ACTION_POINTER_UP ||
                isButtonRelease
            ) {
                secondaryClickActive = false
            }
            return true
        }

        return false
    }

    override fun dispatchTouchEvent(ev: MotionEvent): Boolean {
        if (handleMouseBackEvent(ev)) return true
        return super.dispatchTouchEvent(ev)
    }

    override fun dispatchGenericMotionEvent(ev: MotionEvent): Boolean {
        if (handleMouseBackEvent(ev)) return true
        return super.dispatchGenericMotionEvent(ev)
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (event.action == KeyEvent.ACTION_DOWN) {
            val jsCode = when (event.keyCode) {
                KeyEvent.KEYCODE_BACK,
                KeyEvent.KEYCODE_ESCAPE,
                KeyEvent.KEYCODE_BUTTON_B,
                KeyEvent.KEYCODE_NAVIGATE_OUT -> 27
                KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE -> 179
                KeyEvent.KEYCODE_MEDIA_PLAY -> 415
                KeyEvent.KEYCODE_MEDIA_PAUSE -> 19
                KeyEvent.KEYCODE_MEDIA_STOP -> 427
                KeyEvent.KEYCODE_MEDIA_REWIND -> 412
                KeyEvent.KEYCODE_MEDIA_FAST_FORWARD -> 417
                KeyEvent.KEYCODE_INFO -> 457
                KeyEvent.KEYCODE_MENU -> 120
                KeyEvent.KEYCODE_CHANNEL_UP -> 33
                KeyEvent.KEYCODE_CHANNEL_DOWN -> 34
                else -> null
            }
            if (jsCode != null) {
                dispatchSyntheticKey("keydown", jsCode)
                return true
            }
        } else if (event.action == KeyEvent.ACTION_UP) {
            when (event.keyCode) {
                KeyEvent.KEYCODE_BACK,
                KeyEvent.KEYCODE_ESCAPE,
                KeyEvent.KEYCODE_BUTTON_B,
                KeyEvent.KEYCODE_NAVIGATE_OUT -> return true
                KeyEvent.KEYCODE_MEDIA_REWIND -> {
                    dispatchSyntheticKey("keyup", 412)
                    return true
                }
                KeyEvent.KEYCODE_MEDIA_FAST_FORWARD -> {
                    dispatchSyntheticKey("keyup", 417)
                    return true
                }
            }
        }
        return super.dispatchKeyEvent(event)
    }

    private fun dispatchSyntheticKey(eventType: String, keyCode: Int) {
        val keyName = when (keyCode) {
            27 -> "Escape"
            179 -> "MediaPlayPause"
            else -> ""
        }
        val script = """
            (function(){
              var ev = new KeyboardEvent('$eventType', {
                key: '$keyName',
                keyCode: $keyCode,
                which: $keyCode,
                bubbles: true,
                cancelable: true
              });
              Object.defineProperty(ev, 'keyCode', { get: function(){ return $keyCode; } });
              Object.defineProperty(ev, 'which', { get: function(){ return $keyCode; } });
              window.dispatchEvent(ev);
            })();
        """.trimIndent()
        webView.post { webView.evaluateJavascript(script, null) }
    }

    private fun dispatchPlayerEvent(eventJson: JSONObject) {
        val payload = eventJson.toString()
        val js = "window.__onAndroidPlayerEvent && window.__onAndroidPlayerEvent($payload);"
        webView.post { webView.evaluateJavascript(js, null) }
    }

    private fun resolveDeepLink(intent: Intent?): String? {
        val data = intent?.data ?: return null
        if (!"sergplayer".equals(data.scheme, ignoreCase = true)) return null
        return data.toString()
    }

    private fun dispatchPendingDeepLink() {
        if (!webPageLoaded) return
        val uri = pendingDeepLink ?: return
        pendingDeepLink = null
        val payload = JSONObject().put("uri", uri).toString()
        val js = "window.__aspOpenTvProgram && window.__aspOpenTvProgram($payload);"
        webView.post { webView.evaluateJavascript(js, null) }
    }

    private fun enableImmersiveMode() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            window.insetsController?.let { controller ->
                controller.hide(WindowInsets.Type.statusBars() or WindowInsets.Type.navigationBars())
                controller.systemBarsBehavior = WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            }
        } else {
            @Suppress("DEPRECATION")
            window.decorView.systemUiVisibility = (
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                    or View.SYSTEM_UI_FLAG_FULLSCREEN
                    or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    or View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                )
        }
    }

    private fun openUrlExternally(url: String): Boolean {
        return try {
            val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url)).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            startActivity(intent)
            true
        } catch (_: Throwable) {
            false
        }
    }

    private fun waitForService(): LocalEngineService? {
        synchronized(serviceLock) {
            if (engineService == null) {
                try {
                    serviceLock.wait(3000)
                } catch (_: InterruptedException) {
                }
            }
            return engineService
        }
    }

    inner class AndroidHostBridge {
        @JavascriptInterface
        fun exitApp() {
            runOnUiThread {
                EngineHostHolder.stop()
                try {
                    stopService(Intent(this@MainActivity, LocalEngineService::class.java))
                } catch (_: Throwable) {
                }
                finishAndRemoveTask()
            }
        }

        @JavascriptInterface
        fun openExternalUrl(url: String): Boolean {
            return openUrlExternally(url)
        }

        @JavascriptInterface
        fun serviceRequest(method: String, paramsJson: String): String {
            return EngineHostHolder.ensureStarted(applicationContext).handleBridgeRequest(method, paramsJson)
        }

        @JavascriptInterface
        fun updateTvChannels(json: String): String {
            return TvChannelPublisher.syncFromJson(applicationContext, json).toString()
        }

        @JavascriptInterface
        fun requestTvChannels(): String {
            return TvChannelPublisher.publishCached(applicationContext).toString()
        }

        @JavascriptInterface
        fun takePendingDeepLink(): String {
            val uri = pendingDeepLink ?: ""
            pendingDeepLink = null
            return uri
        }

        @JavascriptInterface
        fun addTvChannelsToHome(): String {
            return TvChannelPublisher.requestChannelsBrowsable(applicationContext).toString()
        }

        @JavascriptInterface
        fun nativePlayerPlay(
            url: String,
            startAtSec: Double,
            headersJson: String,
            subtitlesJson: String,
            startPaused: Boolean
        ) {
            runOnUiThread {
                webView.setBackgroundColor(Color.TRANSPARENT)
                nativePlayer.play(url, startAtSec, headersJson, subtitlesJson, startPaused)
            }
        }

        @JavascriptInterface
        fun nativePlayerPause() {
            nativePlayer.pause()
        }

        @JavascriptInterface
        fun nativePlayerResume() {
            nativePlayer.resume()
        }

        @JavascriptInterface
        fun nativePlayerSeek(sec: Double) {
            nativePlayer.seekTo(sec)
        }

        @JavascriptInterface
        fun nativePlayerSetRate(rate: Double) {
            nativePlayer.setPlaybackRate(rate)
        }

        @JavascriptInterface
        fun nativePlayerSelectAudio(index: Int) {
            nativePlayer.selectAudio(index)
        }

        @JavascriptInterface
        fun nativePlayerSelectSubtitle(index: Int) {
            nativePlayer.selectSubtitle(index)
        }

        @JavascriptInterface
        fun nativePlayerSelectQuality(index: Int) {
            nativePlayer.selectQuality(index)
        }

        @JavascriptInterface
        fun nativePlayerStop() {
            runOnUiThread {
                nativePlayer.stop()
                webView.setBackgroundColor(Color.BLACK)
            }
        }

        @JavascriptInterface
        fun openExternalPlayer(url: String, title: String): Boolean {
            return try {
                val intent = Intent(Intent.ACTION_VIEW).apply {
                    setDataAndType(Uri.parse(url), "video/*")
                    putExtra("title", title)
                }
                val chooser = Intent.createChooser(intent, "Открыть в плеере").apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                startActivity(chooser)
                true
            } catch (_: Throwable) {
                false
            }
        }
    }
}
