package com.serg4.player

import android.app.Activity
import android.content.Context
import android.graphics.Color
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.view.View
import android.view.WindowManager
import androidx.annotation.OptIn
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.Format
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.PlaybackException
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.common.TrackSelectionOverride
import androidx.media3.common.Tracks
import androidx.media3.common.VideoSize
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DataSource
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.datasource.HttpDataSource
import androidx.media3.datasource.okhttp.OkHttpDataSource
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.Renderer
import androidx.media3.exoplayer.analytics.AnalyticsListener
import androidx.media3.exoplayer.audio.AudioRendererEventListener
import androidx.media3.exoplayer.audio.AudioSink
import androidx.media3.exoplayer.mediacodec.MediaCodecSelector
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.exoplayer.source.UnrecognizedInputFormatException
import androidx.media3.extractor.DefaultExtractorsFactory
import androidx.media3.ui.PlayerView
import okhttp3.ConnectionPool
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONArray
import org.json.JSONObject
import org.videolan.libvlc.LibVLC
import org.videolan.libvlc.Media as VlcMedia
import org.videolan.libvlc.MediaPlayer as VlcMediaPlayer
import org.videolan.libvlc.util.VLCVideoLayout
import java.net.Proxy
import java.util.Locale
import java.util.concurrent.TimeUnit
import kotlin.math.abs

@OptIn(UnstableApi::class)
class NativePlayerController(
    private val activity: Activity,
    private val playerView: PlayerView,
    private val vlcVideoLayout: VLCVideoLayout,
    private val onEvent: (JSONObject) -> Unit,
) {
    private data class TrackRef(val group: Tracks.Group, val trackIndex: Int)

    private var player: ExoPlayer? = null
    private var libVlc: LibVLC? = null
    private var vlcPlayer: VlcMediaPlayer? = null
    private var usingVlc = false
    private var vlcSoftVideo = false
    private var vlcPauseOnFirstPlay = false
    private var vlcPendingSeekSec = 0.0
    private var vlcLoopbackRetries = 0

    private var active = false
    private var streamUrl: String = ""
    private var initialStartSec = 0.0
    private var lastHeadersJson: String = ""
    private var lastSubtitlesJson: String = ""
    private var lastStartPaused = false
    private var subtitleConfigs: List<MediaItem.SubtitleConfiguration> = emptyList()
    private var retriedAsHls = false
    private var switchedToVlc = false
    private var loopbackIoRetries = 0
    private var hasError = false
    private var finishedNaturally = false
    private var wasPlayingBeforePause = false
    private var lastVideoWidth = 0
    private var lastVideoHeight = 0
    private var decoderMode: String = "unknown"

    private val audioTrackRefs = mutableListOf<TrackRef>()
    private val subtitleTrackRefs = mutableListOf<TrackRef>()
    private val videoLevelRefs = mutableListOf<TrackRef>()
    private val vlcAudioTrackIds = mutableListOf<Int>()
    private val vlcSubtitleTrackIds = mutableListOf<Int>()

    private val mainHandler = Handler(Looper.getMainLooper())
    private var ticker: Runnable? = null
    private var ioRetryRunnable: Runnable? = null

    private val loopbackOkHttpClient: OkHttpClient by lazy {
        OkHttpClient.Builder()
            .proxy(Proxy.NO_PROXY)
            .connectionPool(ConnectionPool(0, 1, TimeUnit.MILLISECONDS))
            .retryOnConnectionFailure(true)
            .connectTimeout(20, TimeUnit.SECONDS)
            .readTimeout(180, TimeUnit.SECONDS)
            .followRedirects(true)
            .followSslRedirects(true)
            .build()
    }

    init {
        playerView.useController = false
        playerView.isFocusable = false
        playerView.isFocusableInTouchMode = false
        playerView.setShowBuffering(PlayerView.SHOW_BUFFERING_NEVER)
        playerView.setShutterBackgroundColor(Color.BLACK)
        playerView.visibility = View.GONE

        vlcVideoLayout.isFocusable = false
        vlcVideoLayout.isFocusableInTouchMode = false
        vlcVideoLayout.visibility = View.GONE
    }

    fun isActive(): Boolean = active

    fun play(
        url: String,
        startAtSec: Double,
        headersJson: String,
        subtitlesJson: String,
        startPaused: Boolean,
    ) {
        val (preferVlc, softVideo) = shouldStartWithVlc(url)
        if (preferVlc) {
            playWithVlc(url, startAtSec, headersJson, subtitlesJson, startPaused, forceSoftVideo = softVideo)
        } else {
            playWithExo(url, startAtSec, headersJson, subtitlesJson, startPaused)
        }
    }

    private fun shouldStartWithVlc(url: String): Pair<Boolean, Boolean> {
        val path = try {
            Uri.parse(url).path?.lowercase(Locale.US).orEmpty()
        } catch (_: Throwable) {
            url.substringBefore('?').lowercase(Locale.US)
        }
        return when {
            path.endsWith(".avi") || path.endsWith(".divx") || path.endsWith(".xvid") -> Pair(true, true)
            path.endsWith(".mpg") ||
                path.endsWith(".mpeg") ||
                path.endsWith(".vob") ||
                path.endsWith(".m2ts") ||
                path.endsWith(".wmv") ||
                path.endsWith(".flv") ||
                path.endsWith(".asf") ||
                path.endsWith(".rmvb") -> Pair(true, false)
            else -> Pair(false, false)
        }
    }

    private fun isVlcPreferredVideoMime(mime: String?): Boolean {
        if (mime.isNullOrBlank()) return false
        return mime.equals(MimeTypes.VIDEO_MP4V, ignoreCase = true) ||
            mime.equals("video/divx", ignoreCase = true) ||
            mime.equals("video/xvid", ignoreCase = true) ||
            mime.equals(MimeTypes.VIDEO_MPEG2, ignoreCase = true) ||
            mime.equals("video/wvc1", ignoreCase = true) ||
            mime.equals("video/vc1", ignoreCase = true)
    }

    private fun parseHeaders(headersJson: String): Triple<String, String, Map<String, String>> {
        val headersMap = mutableMapOf<String, String>()
        if (headersJson.isNotBlank()) {
            try {
                val obj = JSONObject(headersJson)
                val keys = obj.keys()
                while (keys.hasNext()) {
                    val k = keys.next()
                    val v = obj.optString(k)
                    if (k.isNotEmpty() && v.isNotEmpty()) headersMap[k] = v
                }
            } catch (_: Throwable) {
            }
        }
        val defaultUa =
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
        val customUa = headersMap.entries.firstOrNull { it.key.equals("user-agent", ignoreCase = true) }?.value
        val referer = headersMap.entries.firstOrNull { it.key.equals("referer", ignoreCase = true) }?.value.orEmpty()
        val otherHeaders = headersMap.filterKeys { !it.equals("user-agent", ignoreCase = true) }
        val effectiveUa = if (!customUa.isNullOrBlank()) customUa else defaultUa
        return Triple(effectiveUa, referer, otherHeaders)
    }

    private fun isLoopbackUrl(url: String): Boolean {
        val uriHost = try {
            Uri.parse(url).host?.lowercase(Locale.US) ?: ""
        } catch (_: Throwable) {
            ""
        }
        return uriHost == "127.0.0.1" || uriHost == "localhost" || uriHost == "::1"
    }

    private fun playWithExo(
        url: String,
        startAtSec: Double,
        headersJson: String,
        subtitlesJson: String,
        startPaused: Boolean,
    ) {
        runOnUi {
            releaseInternal(hideView = false)
            if (url.isBlank()) {
                emitError("EMPTY_URL", "Empty stream URL")
                return@runOnUi
            }

            active = true
            usingVlc = false
            streamUrl = url
            initialStartSec = startAtSec.coerceAtLeast(0.0)
            lastHeadersJson = headersJson
            lastSubtitlesJson = subtitlesJson
            lastStartPaused = startPaused
            retriedAsHls = false
            switchedToVlc = false
            loopbackIoRetries = 0
            hasError = false
            finishedNaturally = false
            wasPlayingBeforePause = false
            lastVideoWidth = 0
            lastVideoHeight = 0
            decoderMode = "unknown"
            audioTrackRefs.clear()
            subtitleTrackRefs.clear()
            videoLevelRefs.clear()

            vlcVideoLayout.visibility = View.GONE
            playerView.visibility = View.VISIBLE
            activity.window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

            val (effectiveUa, _, otherHeaders) = parseHeaders(headersJson)
            val isLoopback = isLoopbackUrl(url)

            val dataSourceFactory: DataSource.Factory = if (isLoopback) {
                val loopbackHeaders = otherHeaders.toMutableMap().apply {
                    put("Connection", "close")
                }
                OkHttpDataSource.Factory(loopbackOkHttpClient)
                    .setUserAgent(effectiveUa)
                    .setDefaultRequestProperties(loopbackHeaders)
            } else {
                DefaultHttpDataSource.Factory()
                    .setAllowCrossProtocolRedirects(true)
                    .setConnectTimeoutMs(20_000)
                    .setReadTimeoutMs(90_000)
                    .setUserAgent(effectiveUa)
                    .apply {
                        if (otherHeaders.isNotEmpty()) setDefaultRequestProperties(otherHeaders)
                    }
            }

            val extractorsFactory = DefaultExtractorsFactory()
                .setConstantBitrateSeekingEnabled(true)

            val loadControl = DefaultLoadControl.Builder()
                .setBufferDurationsMs(15_000, 45_000, 1_500, 3_000)
                .build()

            val audioAttributes = AudioAttributes.Builder()
                .setUsage(C.USAGE_MEDIA)
                .setContentType(C.AUDIO_CONTENT_TYPE_MOVIE)
                .build()

            val renderersFactory = object : DefaultRenderersFactory(activity) {
                override fun buildAudioRenderers(
                    context: Context,
                    extensionRendererMode: Int,
                    mediaCodecSelector: MediaCodecSelector,
                    enableDecoderFallback: Boolean,
                    audioSink: AudioSink,
                    eventHandler: Handler,
                    eventListener: AudioRendererEventListener,
                    out: ArrayList<Renderer>,
                ) {
                    // Always prefer FfmpegAudioRenderer over Android's system c2.android.aac.decoder:
                    // FFmpeg handles AAC Main (mp4a.40.1), multichannel AAC, LATM, AC3, E-AC3, DTS,
                    // TrueHD, FLAC, ALAC, Opus, Vorbis, MP3/MP2 cleanly on all devices.
                    super.buildAudioRenderers(
                        context,
                        EXTENSION_RENDERER_MODE_PREFER,
                        mediaCodecSelector,
                        enableDecoderFallback,
                        audioSink,
                        eventHandler,
                        eventListener,
                        out,
                    )
                }
            }
                .setExtensionRendererMode(DefaultRenderersFactory.EXTENSION_RENDERER_MODE_ON)
                .setEnableDecoderFallback(true)

            val exo = ExoPlayer.Builder(activity, renderersFactory)
                .setMediaSourceFactory(DefaultMediaSourceFactory(dataSourceFactory, extractorsFactory))
                .setLoadControl(loadControl)
                .setAudioAttributes(audioAttributes, true)
                .setSeekBackIncrementMs(10_000)
                .setSeekForwardIncrementMs(10_000)
                .build()

            val parsedSubs = mutableListOf<MediaItem.SubtitleConfiguration>()
            if (subtitlesJson.isNotBlank()) {
                try {
                    val arr = JSONArray(subtitlesJson)
                    for (i in 0 until arr.length()) {
                        val item = arr.optJSONObject(i) ?: continue
                        val subUrl = item.optString("url")
                        if (subUrl.isBlank() || subUrl.contains("/torrent/stream/", ignoreCase = true)) continue
                        val format = item.optString("format").lowercase(Locale.US)
                        val mime = when {
                            format.contains("vtt") || subUrl.contains(".vtt", true) -> MimeTypes.TEXT_VTT
                            format.contains("ass") || format.contains("ssa") || subUrl.contains(".ass", true) -> MimeTypes.TEXT_SSA
                            else -> MimeTypes.APPLICATION_SUBRIP
                        }
                        val builder = MediaItem.SubtitleConfiguration.Builder(Uri.parse(subUrl))
                            .setMimeType(mime)
                            .setLabel(item.optString("label").ifBlank { "Sub ${i + 1}" })
                        val lang = item.optString("lang")
                        if (lang.isNotBlank()) builder.setLanguage(lang)
                        parsedSubs.add(builder.build())
                    }
                } catch (_: Throwable) {
                }
            }
            subtitleConfigs = parsedSubs

            exo.trackSelectionParameters = exo.trackSelectionParameters
                .buildUpon()
                .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, true)
                .clearOverridesOfType(C.TRACK_TYPE_TEXT)
                .build()

            exo.addAnalyticsListener(object : AnalyticsListener {
                override fun onVideoDecoderInitialized(
                    eventTime: AnalyticsListener.EventTime,
                    decoderName: String,
                    initializedTimestampMs: Long,
                    initializationDurationMs: Long,
                ) {
                    val lower = decoderName.lowercase(Locale.US)
                    val nextMode = when {
                        lower.startsWith("c2.android.") ||
                            lower.startsWith("omx.google.") ||
                            lower.contains("ffmpeg") ||
                            lower.contains("dav1d") ||
                            lower.contains("libvpx") ||
                            lower.contains(".sw.") -> "sw"
                        lower.isNotBlank() -> "hw"
                        else -> "unknown"
                    }
                    if (nextMode != decoderMode) {
                        decoderMode = nextMode
                        emitTracks(exo)
                    }
                }
            })

            exo.addListener(object : Player.Listener {
                override fun onPlaybackStateChanged(playbackState: Int) {
                    if (player !== exo || !active || hasError || switchedToVlc) return
                    when (playbackState) {
                        Player.STATE_BUFFERING -> {
                            emitState(exo, "buffering")
                        }
                        Player.STATE_READY -> {
                            loopbackIoRetries = 0
                            initialStartSec = 0.0
                            if (exo.isPlaying || exo.playWhenReady) {
                                emitState(exo, "playing")
                            } else {
                                emitState(exo, "paused")
                            }
                        }
                        Player.STATE_ENDED -> {
                            if (!finishedNaturally) {
                                finishedNaturally = true
                                emitState(exo, "ended")
                            }
                        }
                    }
                }

                override fun onIsPlayingChanged(isPlaying: Boolean) {
                    if (player !== exo || !active || hasError || switchedToVlc) return
                    if (exo.playbackState == Player.STATE_ENDED) return
                    if (isPlaying) {
                        emitState(exo, "playing")
                    } else if (exo.playbackState == Player.STATE_BUFFERING) {
                        emitState(exo, "buffering")
                    } else if (exo.playbackState == Player.STATE_READY) {
                        emitState(exo, "paused")
                    }
                }

                override fun onTracksChanged(tracks: Tracks) {
                    if (player !== exo || !active || hasError || switchedToVlc) return
                    var needsVlcSoftVideo = false
                    for (group in tracks.groups) {
                        if (group.type == C.TRACK_TYPE_VIDEO) {
                            for (i in 0 until group.length) {
                                val fmt = group.getTrackFormat(i)
                                if (isVlcPreferredVideoMime(fmt.sampleMimeType)) {
                                    needsVlcSoftVideo = true
                                    break
                                }
                            }
                        }
                        if (needsVlcSoftVideo) break
                    }
                    if (needsVlcSoftVideo) {
                        // Android MediaCodec MPEG-4 Part 2 only implements 3GP Simple Profile
                        // (no packed B-frames -> stutters & macroblock artifacts on Xvid/DivX).
                        // Seamlessly hand off to inline LibVLC software avcodec.
                        switchedToVlc = true
                        val resumeSec = currentTimeSec(exo).coerceAtLeast(initialStartSec)
                        val targetUrl = streamUrl
                        val hdrs = lastHeadersJson
                        val subs = lastSubtitlesJson
                        val paused = lastStartPaused
                        mainHandler.post {
                            if (!active) return@post
                            playWithVlc(targetUrl, resumeSec, hdrs, subs, paused, forceSoftVideo = true)
                        }
                        return
                    }
                    emitTracks(exo)
                }

                override fun onVideoSizeChanged(videoSize: VideoSize) {
                    if (player !== exo || !active || switchedToVlc) return
                    if (videoSize.width > 0 && videoSize.height > 0) {
                        lastVideoWidth = videoSize.width
                        lastVideoHeight = videoSize.height
                        emitTracks(exo)
                    }
                }

                override fun onPlayerError(error: PlaybackException) {
                    if (player !== exo || !active || switchedToVlc) return
                    if (!retriedAsHls && (
                            error.cause is UnrecognizedInputFormatException ||
                                error.errorCode == PlaybackException.ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED
                            )
                    ) {
                        retriedAsHls = true
                        exo.setMediaItem(buildMediaItem(forceHls = true))
                        exo.prepare()
                        exo.playWhenReady = !startPaused
                        emitState(exo, "buffering")
                        return
                    }
                    val causeMsg = error.cause?.message ?: error.message ?: ""
                    val isTransientLoopbackIo =
                        isLoopback &&
                            loopbackIoRetries < 3 &&
                            (error.errorCode == PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_FAILED ||
                                error.errorCode == PlaybackException.ERROR_CODE_IO_READ_POSITION_OUT_OF_RANGE ||
                                causeMsg.contains("unexpected end of stream", ignoreCase = true))
                    if (isTransientLoopbackIo) {
                        loopbackIoRetries += 1
                        emitState(exo, "buffering")
                        ioRetryRunnable?.let { mainHandler.removeCallbacks(it) }
                        val retry = Runnable {
                            if (player !== exo || !active || hasError) return@Runnable
                            exo.prepare()
                            exo.playWhenReady = !startPaused
                        }
                        ioRetryRunnable = retry
                        mainHandler.postDelayed(retry, 1500L)
                        return
                    }

                    // Unless this is a hard HTTP error status from the local engine (e.g. 404/502),
                    // hand off to inline LibVLC which decodes all containers and profiles.
                    val isLocalHttpError = isLoopback && error.cause is HttpDataSource.InvalidResponseCodeException
                    if (!isLocalHttpError) {
                        switchedToVlc = true
                        val resumeSec = currentTimeSec(exo).coerceAtLeast(initialStartSec)
                        val targetUrl = streamUrl
                        val hdrs = lastHeadersJson
                        val subs = lastSubtitlesJson
                        val paused = lastStartPaused
                        emitState(exo, "buffering")
                        mainHandler.post {
                            if (!active) return@post
                            playWithVlc(targetUrl, resumeSec, hdrs, subs, paused, forceSoftVideo = false)
                        }
                        return
                    }

                    hasError = true
                    stopTicker()
                    val causeText = error.cause?.let { "${it.javaClass.simpleName}: ${it.message ?: ""}" } ?: ""
                    val nestedText = error.cause?.cause?.message?.takeIf { it.isNotBlank() } ?: ""
                    val httpErr = error.cause as? HttpDataSource.InvalidResponseCodeException
                    val httpUrlText = httpErr?.let {
                        val safeUri = it.dataSpec.uri.toString().replace(Regex("([?&]room=)[^&]+"), "$1***")
                        "URI: $safeUri"
                    } ?: ""
                    val httpBodyText = httpErr?.let {
                        try {
                            String(it.responseBody, Charsets.UTF_8).trim().take(160)
                        } catch (_: Throwable) {
                            ""
                        }
                    } ?: ""
                    val details = listOf(error.message ?: "", causeText, nestedText, httpUrlText, httpBodyText)
                        .filter { it.isNotBlank() }
                        .distinct()
                        .joinToString("\n")
                    reportFinalError(error.errorCodeName, details, isLoopback) { player === exo && active && hasError }
                }
            })

            player = exo
            playerView.player = exo
            exo.setMediaItem(buildMediaItem(forceHls = false))
            val startAtMs = (startAtSec * 1000.0).toLong().coerceAtLeast(0L)
            if (startAtMs > 0L) {
                exo.seekTo(startAtMs)
            }
            exo.prepare()
            exo.playWhenReady = !startPaused
            emitState(exo, if (startPaused) "paused" else "buffering")
            startTicker()
        }
    }

    private fun ensureLibVlc(effectiveUa: String): LibVLC {
        var current = libVlc
        if (current == null || current.isReleased) {
            val options = arrayListOf(
                "--network-caching=3000",
                "--file-caching=1500",
                "--http-reconnect",
                "--no-video-title-show",
            )
            current = LibVLC(activity.applicationContext, options)
            libVlc = current
        }
        try {
            current.setUserAgent("sergPlayer", effectiveUa)
        } catch (_: Throwable) {
        }
        return current
    }

    private fun playWithVlc(
        url: String,
        startAtSec: Double,
        headersJson: String,
        subtitlesJson: String,
        startPaused: Boolean,
        forceSoftVideo: Boolean,
    ) {
        runOnUi {
            releaseInternal(hideView = false)
            if (url.isBlank()) {
                emitError("EMPTY_URL", "Empty stream URL")
                return@runOnUi
            }

            active = true
            usingVlc = true
            vlcSoftVideo = forceSoftVideo
            streamUrl = url
            initialStartSec = startAtSec.coerceAtLeast(0.0)
            lastHeadersJson = headersJson
            lastSubtitlesJson = subtitlesJson
            lastStartPaused = startPaused
            vlcPauseOnFirstPlay = startPaused
            vlcPendingSeekSec = if (startAtSec > 0.5) startAtSec else 0.0
            vlcLoopbackRetries = 0
            hasError = false
            finishedNaturally = false
            wasPlayingBeforePause = false
            lastVideoWidth = 0
            lastVideoHeight = 0
            decoderMode = if (forceSoftVideo) "sw" else "hw"
            vlcAudioTrackIds.clear()
            vlcSubtitleTrackIds.clear()

            playerView.visibility = View.GONE
            vlcVideoLayout.visibility = View.VISIBLE
            activity.window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

            val (effectiveUa, referer, _) = parseHeaders(headersJson)
            val isLoopback = isLoopbackUrl(url)

            val mp: VlcMediaPlayer
            try {
                val vlc = ensureLibVlc(effectiveUa)
                mp = VlcMediaPlayer(vlc)
                mp.attachViews(vlcVideoLayout, null, true, true)
                mp.setVideoScale(VlcMediaPlayer.ScaleType.SURFACE_BEST_FIT)

                val media = VlcMedia(vlc, Uri.parse(url))
                media.setHWDecoderEnabled(!forceSoftVideo, false)
                media.addOption(":http-user-agent=$effectiveUa")
                if (referer.isNotBlank()) {
                    media.addOption(":http-referrer=$referer")
                }
                media.addOption(":network-caching=3000")
                if (startAtSec > 0.5) {
                    media.addOption(":start-time=${String.format(Locale.US, "%.1f", startAtSec)}")
                }
                mp.setMedia(media)
                media.release()
            } catch (t: Throwable) {
                hasError = true
                emitError("VLC_INIT_ERROR", t.message ?: t.javaClass.simpleName)
                return@runOnUi
            }

            mp.setEventListener { event ->
                runOnUi {
                    if (vlcPlayer !== mp || !active || hasError) return@runOnUi
                    when (event.type) {
                        VlcMediaPlayer.Event.Opening -> {
                            if (!vlcPauseOnFirstPlay) {
                                emitVlcState(mp, "buffering")
                            }
                        }
                        VlcMediaPlayer.Event.Buffering -> {
                            if (event.buffering < 100f && !mp.isPlaying && !vlcPauseOnFirstPlay) {
                                emitVlcState(mp, "buffering")
                            }
                        }
                        VlcMediaPlayer.Event.Playing -> {
                            vlcLoopbackRetries = 0
                            if (vlcPendingSeekSec > 0.5) {
                                val targetMs = (vlcPendingSeekSec * 1000.0).toLong()
                                val len = mp.length
                                if (len > 0L && abs(mp.time - targetMs) > 2500L) {
                                    mp.setTime(targetMs)
                                }
                                vlcPendingSeekSec = 0.0
                            }
                            if (vlcPauseOnFirstPlay) {
                                vlcPauseOnFirstPlay = false
                                mp.pause()
                                emitVlcState(mp, "paused")
                            } else {
                                emitVlcState(mp, "playing")
                            }
                            emitVlcTracks(mp)
                        }
                        VlcMediaPlayer.Event.Paused -> {
                            if (!finishedNaturally) {
                                emitVlcState(mp, "paused")
                            }
                        }
                        VlcMediaPlayer.Event.EndReached -> {
                            if (!finishedNaturally) {
                                finishedNaturally = true
                                emitVlcState(mp, "ended")
                            }
                        }
                        VlcMediaPlayer.Event.Vout,
                        VlcMediaPlayer.Event.ESAdded,
                        VlcMediaPlayer.Event.ESSelected,
                        VlcMediaPlayer.Event.LengthChanged -> {
                            emitVlcTracks(mp)
                        }
                        VlcMediaPlayer.Event.EncounteredError -> {
                            if (isLoopback && vlcLoopbackRetries < 2) {
                                vlcLoopbackRetries += 1
                                emitVlcState(mp, "buffering")
                                ioRetryRunnable?.let { mainHandler.removeCallbacks(it) }
                                val retry = Runnable {
                                    if (vlcPlayer !== mp || !active || hasError) return@Runnable
                                    try {
                                        mp.stop()
                                        mp.play()
                                    } catch (_: Throwable) {
                                    }
                                }
                                ioRetryRunnable = retry
                                mainHandler.postDelayed(retry, 1500L)
                                return@runOnUi
                            }
                            hasError = true
                            stopTicker()
                            reportFinalError("VLC_PLAYBACK_ERROR", "LibVLC failed to play stream", isLoopback) {
                                vlcPlayer === mp && active && hasError
                            }
                        }
                    }
                }
            }

            vlcPlayer = mp
            mp.play()
            // Disable embedded subtitles initially to match ExoPlayer's default ("Off")
            try {
                mp.setSpuTrack(-1)
            } catch (_: Throwable) {
            }
            emitVlcState(mp, if (startPaused) "paused" else "buffering")
            startTicker()
        }
    }

    private fun reportFinalError(
        codeName: String,
        details: String,
        isLoopback: Boolean,
        stillValid: () -> Boolean,
    ) {
        if (isLoopback && streamUrl.contains("/torrent/stream/", ignoreCase = true)) {
            val failedUrl = streamUrl
            Thread({
                val diag = fetchLoopbackEngineDiag(failedUrl)
                val finalDetails = if (diag.isNotBlank()) {
                    if (details.isNotBlank()) "$details\n$diag" else diag
                } else {
                    details
                }
                mainHandler.post {
                    if (stillValid()) {
                        emitError(codeName, finalDetails)
                    }
                }
            }, "PlayerEngineDiag").apply {
                isDaemon = true
                start()
            }
        } else {
            emitError(codeName, details)
        }
    }

    fun pause() {
        runOnUi {
            if (usingVlc) {
                val mp = vlcPlayer ?: return@runOnUi
                vlcPauseOnFirstPlay = false
                mp.pause()
                emitVlcState(mp, "paused")
                return@runOnUi
            }
            val exo = player ?: return@runOnUi
            exo.pause()
            emitState(exo, "paused")
        }
    }

    fun resume() {
        runOnUi {
            if (usingVlc) {
                val mp = vlcPlayer ?: return@runOnUi
                vlcPauseOnFirstPlay = false
                mp.play()
                emitVlcState(mp, "playing")
                return@runOnUi
            }
            val exo = player ?: return@runOnUi
            exo.play()
            emitState(exo, if (exo.playbackState == Player.STATE_BUFFERING) "buffering" else "playing")
        }
    }

    fun seekTo(sec: Double) {
        runOnUi {
            val ms = (sec * 1000.0).toLong().coerceAtLeast(0L)
            if (usingVlc) {
                val mp = vlcPlayer ?: return@runOnUi
                if (mp.length > 0L) {
                    mp.setTime(ms.coerceAtMost(mp.length))
                } else {
                    vlcPendingSeekSec = sec.coerceAtLeast(0.0)
                }
                emitVlcTime(mp)
                return@runOnUi
            }
            val exo = player ?: return@runOnUi
            exo.seekTo(ms)
            emitTime(exo)
        }
    }

    fun setPlaybackRate(rate: Double) {
        runOnUi {
            val clamped = rate.toFloat().coerceIn(0.25f, 4.0f)
            if (usingVlc) {
                vlcPlayer?.setRate(clamped)
                return@runOnUi
            }
            val exo = player ?: return@runOnUi
            exo.playbackParameters = PlaybackParameters(clamped)
        }
    }

    fun selectAudio(index: Int) {
        runOnUi {
            if (usingVlc) {
                val mp = vlcPlayer ?: return@runOnUi
                val trackId = vlcAudioTrackIds.getOrNull(index) ?: return@runOnUi
                mp.setAudioTrack(trackId)
                emitVlcTracks(mp)
                return@runOnUi
            }
            val exo = player ?: return@runOnUi
            val ref = audioTrackRefs.getOrNull(index) ?: return@runOnUi
            exo.trackSelectionParameters = exo.trackSelectionParameters
                .buildUpon()
                .setOverrideForType(TrackSelectionOverride(ref.group.mediaTrackGroup, ref.trackIndex))
                .build()
        }
    }

    fun selectSubtitle(index: Int) {
        runOnUi {
            if (usingVlc) {
                val mp = vlcPlayer ?: return@runOnUi
                if (index < 0 || index >= vlcSubtitleTrackIds.size) {
                    mp.setSpuTrack(-1)
                } else {
                    mp.setSpuTrack(vlcSubtitleTrackIds[index])
                }
                emitVlcTracks(mp)
                return@runOnUi
            }
            val exo = player ?: return@runOnUi
            val builder = exo.trackSelectionParameters.buildUpon()
            if (index < 0 || index >= subtitleTrackRefs.size) {
                builder.setTrackTypeDisabled(C.TRACK_TYPE_TEXT, true)
                builder.clearOverridesOfType(C.TRACK_TYPE_TEXT)
            } else {
                val ref = subtitleTrackRefs[index]
                builder.setTrackTypeDisabled(C.TRACK_TYPE_TEXT, false)
                builder.setOverrideForType(TrackSelectionOverride(ref.group.mediaTrackGroup, ref.trackIndex))
            }
            exo.trackSelectionParameters = builder.build()
        }
    }

    fun selectQuality(index: Int) {
        runOnUi {
            if (usingVlc) return@runOnUi
            val exo = player ?: return@runOnUi
            val builder = exo.trackSelectionParameters.buildUpon()
            if (index < 0 || index >= videoLevelRefs.size) {
                builder.clearOverridesOfType(C.TRACK_TYPE_VIDEO)
            } else {
                val ref = videoLevelRefs[index]
                builder.setOverrideForType(TrackSelectionOverride(ref.group.mediaTrackGroup, ref.trackIndex))
            }
            exo.trackSelectionParameters = builder.build()
        }
    }

    fun stop() {
        runOnUi {
            releaseInternal(hideView = true)
        }
    }

    fun destroy() {
        runOnUi {
            releaseInternal(hideView = true)
            try {
                libVlc?.release()
            } catch (_: Throwable) {
            }
            libVlc = null
        }
    }

    fun onActivityPause() {
        runOnUi {
            if (usingVlc) {
                val mp = vlcPlayer ?: return@runOnUi
                wasPlayingBeforePause = mp.isPlaying
                mp.pause()
                return@runOnUi
            }
            val exo = player ?: return@runOnUi
            wasPlayingBeforePause = exo.isPlaying || exo.playWhenReady
            exo.pause()
        }
    }

    fun onActivityResume() {
        runOnUi {
            if (usingVlc) {
                val mp = vlcPlayer ?: return@runOnUi
                if (active && !hasError && wasPlayingBeforePause) {
                    mp.play()
                }
                wasPlayingBeforePause = false
                return@runOnUi
            }
            val exo = player ?: return@runOnUi
            if (active && !hasError && wasPlayingBeforePause) {
                exo.play()
            }
            wasPlayingBeforePause = false
        }
    }

    private fun releaseInternal(hideView: Boolean) {
        ioRetryRunnable?.let { mainHandler.removeCallbacks(it) }
        ioRetryRunnable = null
        loopbackIoRetries = 0
        vlcLoopbackRetries = 0
        stopTicker()
        active = false
        hasError = false
        finishedNaturally = false
        wasPlayingBeforePause = false

        playerView.player = null
        player?.release()
        player = null

        vlcPlayer?.let { mp ->
            try {
                mp.setEventListener(null)
            } catch (_: Throwable) {
            }
            try {
                mp.stop()
            } catch (_: Throwable) {
            }
            try {
                mp.detachViews()
            } catch (_: Throwable) {
            }
            try {
                mp.release()
            } catch (_: Throwable) {
            }
        }
        vlcPlayer = null
        usingVlc = false

        audioTrackRefs.clear()
        subtitleTrackRefs.clear()
        videoLevelRefs.clear()
        vlcAudioTrackIds.clear()
        vlcSubtitleTrackIds.clear()

        if (hideView) {
            playerView.visibility = View.GONE
            vlcVideoLayout.visibility = View.GONE
            activity.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }
    }

    private fun buildMediaItem(forceHls: Boolean): MediaItem {
        val builder = MediaItem.Builder().setUri(Uri.parse(streamUrl))
        if (subtitleConfigs.isNotEmpty()) {
            builder.setSubtitleConfigurations(subtitleConfigs)
        }
        if (forceHls) {
            builder.setMimeType(MimeTypes.APPLICATION_M3U8)
        }
        return builder.build()
    }

    private fun startTicker() {
        stopTicker()
        val runnable = object : Runnable {
            override fun run() {
                if (!active || hasError) return
                if (usingVlc) {
                    val mp = vlcPlayer ?: return
                    emitVlcTime(mp)
                } else {
                    val exo = player ?: return
                    emitTime(exo)
                }
                mainHandler.postDelayed(this, 500L)
            }
        }
        ticker = runnable
        mainHandler.postDelayed(runnable, 500L)
    }

    private fun stopTicker() {
        ticker?.let { mainHandler.removeCallbacks(it) }
        ticker = null
    }

    private fun vlcCurrentTimeSec(mp: VlcMediaPlayer): Double = mp.time.coerceAtLeast(0L) / 1000.0

    private fun vlcDurationSec(mp: VlcMediaPlayer): Double {
        val len = mp.length
        return if (len <= 0L) 0.0 else len / 1000.0
    }

    private fun emitVlcState(mp: VlcMediaPlayer, state: String) {
        val dur = vlcDurationSec(mp)
        val obj = JSONObject().apply {
            put("type", "state")
            put("state", state)
            put("currentTime", vlcCurrentTimeSec(mp))
            put("duration", dur)
            put("buffered", if (mp.isPlaying) 3.0 else 0.0)
            put("live", dur <= 0.0 && !mp.isSeekable)
        }
        onEvent(obj)
    }

    private fun emitVlcTime(mp: VlcMediaPlayer) {
        val dur = vlcDurationSec(mp)
        val obj = JSONObject().apply {
            put("type", "time")
            put("currentTime", vlcCurrentTimeSec(mp))
            put("duration", dur)
            put("buffered", if (mp.isPlaying) 3.0 else 0.0)
            put("live", dur <= 0.0 && !mp.isSeekable)
        }
        onEvent(obj)
    }

    private fun emitVlcTracks(mp: VlcMediaPlayer) {
        vlcAudioTrackIds.clear()
        vlcSubtitleTrackIds.clear()

        val audioArr = JSONArray()
        var selectedAudioIdx = 0
        val currentAudioId = try {
            mp.audioTrack
        } catch (_: Throwable) {
            -1
        }
        val rawAudio = try {
            mp.audioTracks
        } catch (_: Throwable) {
            null
        }
        if (rawAudio != null) {
            for (tr in rawAudio) {
                if (tr.id == -1) continue
                val idx = vlcAudioTrackIds.size
                vlcAudioTrackIds.add(tr.id)
                if (tr.id == currentAudioId) selectedAudioIdx = idx
                val label = tr.name?.trim()?.takeIf { it.isNotEmpty() } ?: "Track ${idx + 1}"
                audioArr.put(
                    JSONObject().apply {
                        put("id", idx)
                        put("name", label)
                    }
                )
            }
        }

        val subArr = JSONArray()
        var selectedSubIdx = -1
        val currentSpuId = try {
            mp.spuTrack
        } catch (_: Throwable) {
            -1
        }
        val rawSubs = try {
            mp.spuTracks
        } catch (_: Throwable) {
            null
        }
        if (rawSubs != null) {
            for (tr in rawSubs) {
                if (tr.id == -1) continue
                val idx = vlcSubtitleTrackIds.size
                vlcSubtitleTrackIds.add(tr.id)
                if (tr.id == currentSpuId) selectedSubIdx = idx
                val label = tr.name?.trim()?.takeIf { it.isNotEmpty() } ?: "Sub ${idx + 1}"
                subArr.put(
                    JSONObject().apply {
                        put("id", idx)
                        put("name", label)
                    }
                )
            }
        }

        val vt = try {
            mp.currentVideoTrack
        } catch (_: Throwable) {
            null
        }
        if (vt != null && vt.width > 0 && vt.height > 0) {
            lastVideoWidth = vt.width
            lastVideoHeight = vt.height
        }
        val vCodec = vt?.codec?.trim().orEmpty()

        val payload = JSONObject().apply {
            put("type", "tracks")
            put("audioTracks", audioArr)
            put("audioIndex", selectedAudioIdx)
            put("subtitleTracks", subArr)
            put("subtitleIndex", selectedSubIdx)
            put("levels", JSONArray())
            put("levelIndex", -1)
            put("videoWidth", lastVideoWidth)
            put("videoHeight", lastVideoHeight)
            put("videoCodec", if (vCodec.isNotEmpty()) "$vCodec (VLC)" else "VLC")
            put("audioCodec", "VLC FFmpeg")
            put("decoderMode", decoderMode)
        }
        onEvent(payload)
    }

    private fun emitState(exo: ExoPlayer, state: String) {
        val obj = JSONObject().apply {
            put("type", "state")
            put("state", state)
            put("currentTime", currentTimeSec(exo))
            put("duration", durationSec(exo))
            put("buffered", bufferedSec(exo))
            put("live", exo.isCurrentMediaItemLive)
        }
        onEvent(obj)
    }

    private fun emitTime(exo: ExoPlayer) {
        val obj = JSONObject().apply {
            put("type", "time")
            put("currentTime", currentTimeSec(exo))
            put("duration", durationSec(exo))
            put("buffered", bufferedSec(exo))
            put("live", exo.isCurrentMediaItemLive)
        }
        onEvent(obj)
    }

    private fun emitError(code: String, message: String) {
        val obj = JSONObject().apply {
            put("type", "error")
            put("code", code)
            put("message", if (message.isNotBlank()) "$code: $message" else code)
        }
        onEvent(obj)
    }

    private fun emitTracks(exo: ExoPlayer) {
        val tracks = exo.currentTracks
        audioTrackRefs.clear()
        subtitleTrackRefs.clear()
        videoLevelRefs.clear()

        val audioArr = JSONArray()
        var selectedAudioIdx = 0
        var activeAudioCodec = ""

        val subArr = JSONArray()
        var selectedSubIdx = -1
        val textDisabled = exo.trackSelectionParameters.disabledTrackTypes.contains(C.TRACK_TYPE_TEXT)

        val levelArr = JSONArray()
        var selectedLevelIdx = -1

        var videoCodec = ""
        var videoWidth = lastVideoWidth
        var videoHeight = lastVideoHeight

        for (group in tracks.groups) {
            when (group.type) {
                C.TRACK_TYPE_VIDEO -> {
                    for (i in 0 until group.length) {
                        val fmt = group.getTrackFormat(i)
                        val selected = group.isTrackSelected(i)
                        if (selected) {
                            if (fmt.width > 0 && fmt.height > 0) {
                                videoWidth = fmt.width
                                videoHeight = fmt.height
                            }
                            videoCodec = formatVideoCodec(fmt)
                        }
                        if (group.isSupported && group.length > 1) {
                            val idx = videoLevelRefs.size
                            videoLevelRefs.add(TrackRef(group, i))
                            if (selected) selectedLevelIdx = idx
                            val label = if (fmt.height > 0) "${fmt.height}p" else "Level ${idx + 1}"
                            val levelObj = JSONObject().apply {
                                put("index", idx)
                                put("label", label)
                                if (fmt.bitrate > 0) put("bitrate", fmt.bitrate)
                            }
                            levelArr.put(levelObj)
                        }
                    }
                }
                C.TRACK_TYPE_AUDIO -> {
                    for (i in 0 until group.length) {
                        if (!group.isTrackSupported(i)) continue
                        val fmt = group.getTrackFormat(i)
                        val idx = audioTrackRefs.size
                        audioTrackRefs.add(TrackRef(group, i))
                        val codec = formatAudioCodec(fmt)
                        if (group.isTrackSelected(i)) {
                            selectedAudioIdx = idx
                            activeAudioCodec = codec
                        }
                        val label = buildAudioTrackLabel(fmt, idx)
                        val detail = buildAudioTrackDetail(fmt, codec)
                        val obj = JSONObject().apply {
                            put("id", idx)
                            put("name", label)
                            if (!fmt.language.isNullOrBlank()) put("lang", fmt.language)
                            if (detail.isNotBlank()) put("detail", detail)
                        }
                        audioArr.put(obj)
                    }
                }
                C.TRACK_TYPE_TEXT -> {
                    for (i in 0 until group.length) {
                        if (!group.isTrackSupported(i)) continue
                        val fmt = group.getTrackFormat(i)
                        val idx = subtitleTrackRefs.size
                        subtitleTrackRefs.add(TrackRef(group, i))
                        if (!textDisabled && group.isTrackSelected(i)) {
                            selectedSubIdx = idx
                        }
                        val label = fmt.label?.takeIf { it.isNotBlank() }
                            ?: fmt.language?.takeIf { it.isNotBlank() }
                            ?: "Sub ${idx + 1}"
                        val obj = JSONObject().apply {
                            put("id", idx)
                            put("name", label)
                            if (!fmt.language.isNullOrBlank()) put("lang", fmt.language)
                        }
                        subArr.put(obj)
                    }
                }
            }
        }

        val payload = JSONObject().apply {
            put("type", "tracks")
            put("audioTracks", audioArr)
            put("audioIndex", selectedAudioIdx)
            put("subtitleTracks", subArr)
            put("subtitleIndex", if (textDisabled) -1 else selectedSubIdx)
            put("levels", if (videoLevelRefs.size > 1) levelArr else JSONArray())
            put("levelIndex", if (exo.trackSelectionParameters.overrides.keys.any { it.type == C.TRACK_TYPE_VIDEO }) selectedLevelIdx else -1)
            put("videoWidth", videoWidth)
            put("videoHeight", videoHeight)
            put("videoCodec", videoCodec)
            put("audioCodec", activeAudioCodec)
            put("decoderMode", decoderMode)
        }
        onEvent(payload)
    }

    private fun currentTimeSec(exo: ExoPlayer): Double = exo.currentPosition.coerceAtLeast(0L) / 1000.0

    private fun durationSec(exo: ExoPlayer): Double {
        val dur = exo.duration
        return if (dur == C.TIME_UNSET || dur <= 0L) 0.0 else dur / 1000.0
    }

    private fun bufferedSec(exo: ExoPlayer): Double =
        (exo.bufferedPosition - exo.currentPosition).coerceAtLeast(0L) / 1000.0

    private fun buildAudioTrackLabel(fmt: Format, idx: Int): String {
        val label = fmt.label?.trim().orEmpty()
        val lang = fmt.language?.trim().orEmpty()
        return when {
            label.isNotEmpty() -> label
            lang.isNotEmpty() && !lang.equals("und", ignoreCase = true) -> lang.uppercase(Locale.US)
            else -> "Track ${idx + 1}"
        }
    }

    private fun buildAudioTrackDetail(fmt: Format, codec: String): String {
        val parts = mutableListOf<String>()
        if (codec.isNotBlank()) parts.add(codec)
        if (fmt.channelCount > 0) {
            val ch = when (fmt.channelCount) {
                8 -> "7.1"
                6 -> "5.1"
                2 -> "2.0"
                1 -> "1.0"
                else -> "${fmt.channelCount}ch"
            }
            parts.add(ch)
        }
        if (fmt.sampleRate > 0) {
            val khz = fmt.sampleRate / 1000.0
            val khzStr = if (khz % 1.0 == 0.0) "${khz.toInt()} kHz" else String.format(Locale.US, "%.1f kHz", khz)
            parts.add(khzStr)
        }
        return parts.joinToString(" · ")
    }

    private fun formatVideoCodec(fmt: Format): String {
        return when (fmt.sampleMimeType) {
            MimeTypes.VIDEO_H264 -> "H.264"
            MimeTypes.VIDEO_H265 -> "H.265 / HEVC"
            MimeTypes.VIDEO_VP9 -> "VP9"
            MimeTypes.VIDEO_VP8 -> "VP8"
            MimeTypes.VIDEO_AV1 -> "AV1"
            MimeTypes.VIDEO_MP4V -> "MPEG-4"
            MimeTypes.VIDEO_MPEG2 -> "MPEG-2"
            MimeTypes.VIDEO_DOLBY_VISION -> "Dolby Vision"
            else -> fmt.codecs?.substringBefore('.')?.takeIf { it.isNotBlank() }
                ?: fmt.sampleMimeType?.substringAfter('/')?.uppercase(Locale.US)
                ?: ""
        }
    }

    private fun formatAudioCodec(fmt: Format): String {
        return when (fmt.sampleMimeType) {
            MimeTypes.AUDIO_AC3 -> "AC3"
            MimeTypes.AUDIO_E_AC3 -> "E-AC3"
            MimeTypes.AUDIO_E_AC3_JOC -> "E-AC3 JOC"
            MimeTypes.AUDIO_AC4 -> "AC-4"
            MimeTypes.AUDIO_DTS -> "DTS"
            MimeTypes.AUDIO_DTS_HD, MimeTypes.AUDIO_DTS_EXPRESS -> "DTS-HD"
            MimeTypes.AUDIO_TRUEHD -> "TrueHD"
            MimeTypes.AUDIO_AAC -> "AAC"
            MimeTypes.AUDIO_OPUS -> "Opus"
            MimeTypes.AUDIO_VORBIS -> "Vorbis"
            MimeTypes.AUDIO_FLAC -> "FLAC"
            MimeTypes.AUDIO_MPEG -> "MP3"
            MimeTypes.AUDIO_MPEG_L2 -> "MP2"
            else -> fmt.codecs?.substringBefore('.')?.takeIf { it.isNotBlank() }
                ?: fmt.sampleMimeType?.substringAfter('/')?.uppercase(Locale.US)
                ?: ""
        }
    }

    private fun fetchLoopbackEngineDiag(playUrl: String): String {
        return try {
            val uri = Uri.parse(playUrl)
            val host = uri.host ?: return ""
            val port = uri.port
            val room = uri.getQueryParameter("room") ?: ""
            val authority = if (port > 0) "$host:$port" else host
            val infoUri = Uri.Builder()
                .scheme(uri.scheme ?: "http")
                .encodedAuthority(authority)
                .path("/torrent/info")
                .apply {
                    if (room.isNotEmpty()) appendQueryParameter("room", room)
                }
                .build()
                .toString()
            val diagClient = OkHttpClient.Builder()
                .proxy(Proxy.NO_PROXY)
                .connectTimeout(1500, TimeUnit.MILLISECONDS)
                .readTimeout(1500, TimeUnit.MILLISECONDS)
                .build()
            diagClient.newCall(Request.Builder().url(infoUri).build()).execute().use { resp ->
                if (!resp.isSuccessful) return "Engine: /info HTTP ${resp.code}"
                val raw = resp.body?.string() ?: return ""
                val obj = JSONObject(raw)
                val mem = obj.optJSONObject("memory")
                val mode = mem?.optString("mode", "") ?: ""
                val usedMb = Math.round((mem?.optLong("chunkBytes", 0L) ?: 0L) / 1048576.0)
                val capMb = Math.round((mem?.optLong("cap", 0L) ?: 0L) / 1048576.0)
                val resolve = obj.optJSONObject("resolve")
                val ok = resolve?.optInt("piecesStored", 0) ?: 0
                val fail = resolve?.optInt("piecesFailed", 0) ?: 0
                val ct = obj.optJSONArray("clientTorrents")?.optJSONObject(0)
                val wires = ct?.optInt("wires", 0) ?: 0
                val dlKb = Math.round((ct?.optLong("downloaded", 0L) ?: 0L) / 1024.0)
                val selCount = ct?.optJSONArray("sel")?.length() ?: 0
                val errPart = listOf(
                    resolve?.optString("lastStoreError", "") ?: "",
                    resolve?.optString("lastStreamError", "") ?: "",
                    resolve?.optString("lastTorrentError", "") ?: "",
                    resolve?.optString("lastClientError", "") ?: "",
                ).firstOrNull { it.isNotBlank() }.orEmpty()
                val base = "Engine: $mode cache=$usedMb/${capMb}MB ok=$ok fail=$fail wires=$wires dl=${dlKb}KB sel=$selCount"
                if (errPart.isNotBlank()) "$base err=$errPart" else base
            }
        } catch (t: Throwable) {
            "Engine diag failed: ${t.message ?: t.javaClass.simpleName}"
        }
    }

    private fun runOnUi(block: () -> Unit) {
        if (Looper.myLooper() == Looper.getMainLooper()) {
            block()
        } else {
            mainHandler.post(block)
        }
    }
}
