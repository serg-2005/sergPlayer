package com.serg4.player

import android.content.ContentUris
import android.content.Context
import android.net.Uri
import android.os.Build
import android.util.Log
import androidx.tvprovider.media.tv.Channel
import androidx.tvprovider.media.tv.ChannelLogoUtils
import androidx.tvprovider.media.tv.PreviewProgram
import androidx.tvprovider.media.tv.TvContractCompat
import org.json.JSONArray
import org.json.JSONObject

/**
 * Publishes the app's favorites and recently watched items as Android TV home
 * screen channels. The web app owns the data; it sends a JSON snapshot through
 * the JavaScript bridge. The last snapshot is cached so the INITIALIZE_PROGRAMS
 * receiver can restore the channels before the UI is opened.
 */
object TvChannelPublisher {
    private const val TAG = "TvChannelPublisher"
    private const val PREFS_NAME = "asp4.tv.channels"
    private const val KEY_PAYLOAD = "payload"
    private const val KEY_CHANNEL_IDS = "channelIds"
    private const val KEY_DISABLED_PROGRAMS = "disabledPrograms"
    private const val KEY_DEFAULT_REQUESTED = "defaultRequested"
    private const val CHANNEL_FAVORITES = "favorites"
    private const val CHANNEL_RECENT = "recent"

    private data class TvProgram(
        val internalId: String,
        val title: String,
        val description: String?,
        val intentUri: String,
        val posterUri: String?,
        val logoUri: String?,
        val live: Boolean,
        val durationMillis: Int,
        val playbackPositionMillis: Int,
        val weight: Int,
    )

    private data class TvChannel(
        val key: String,
        val name: String,
        val description: String?,
        val appLinkIntentUri: String,
        val programs: List<TvProgram>,
    )

    private data class PublishStats(val channels: Int, val programs: Int)

    private fun prefs(context: Context) =
        context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    private fun limited(value: String?, max: Int): String? =
        value?.trim()?.take(max)?.takeIf { it.isNotEmpty() }

    fun syncFromJson(context: Context, json: String): JSONObject {
        return try {
            val root = JSONObject(json)
            val channels = parseChannels(root)
            prefs(context).edit().putString(KEY_PAYLOAD, root.toString()).apply()
            val stats = publish(context, channels)
            JSONObject()
                .put("ok", true)
                .put("supported", Build.VERSION.SDK_INT >= Build.VERSION_CODES.O)
                .put("channels", stats.channels)
                .put("programs", stats.programs)
        } catch (error: Throwable) {
            Log.w(TAG, "Failed to sync channels from JSON", error)
            JSONObject()
                .put("ok", false)
                .put("error", error.message ?: "Invalid TV channel payload")
        }
    }

    fun publishCached(context: Context): JSONObject {
        return try {
            val payload = prefs(context).getString(KEY_PAYLOAD, null)
            // Before the first UI snapshot the receiver still creates the
            // channels, so the default one is already on the home screen.
            val channels = if (payload.isNullOrBlank()) {
                defaultChannels(context)
            } else {
                parseChannels(JSONObject(payload))
            }
            val stats = publish(context, channels)
            JSONObject()
                .put("ok", true)
                .put("supported", Build.VERSION.SDK_INT >= Build.VERSION_CODES.O)
                .put("channels", stats.channels)
                .put("programs", stats.programs)
        } catch (error: Throwable) {
            Log.w(TAG, "Failed to publish cached channels", error)
            JSONObject().put("ok", false).put("error", error.message ?: "Cache error")
        }
    }

    private fun defaultChannels(context: Context): List<TvChannel> = listOf(
        TvChannel(
            key = CHANNEL_FAVORITES,
            name = context.getString(R.string.tv_channel_favorites),
            description = context.getString(R.string.tv_channel_favorites_desc),
            appLinkIntentUri = "sergplayer://home?channel=$CHANNEL_FAVORITES",
            programs = emptyList(),
        ),
        TvChannel(
            key = CHANNEL_RECENT,
            name = context.getString(R.string.tv_channel_recent),
            description = context.getString(R.string.tv_channel_recent_desc),
            appLinkIntentUri = "sergplayer://home?channel=$CHANNEL_RECENT",
            programs = emptyList(),
        ),
    )

    /** Ask the system to show any channel the user has not approved yet. */
    fun requestChannelsBrowsable(context: Context): JSONObject {
        publishCached(context)
        return try {
            val channels = queryChannels(context)
            var requested = 0
            for (channel in channels) {
                if (!channel.isBrowsable) {
                    try {
                        TvContractCompat.requestChannelBrowsable(context, channel.id)
                        requested++
                    } catch (error: Throwable) {
                        Log.w(TAG, "Could not request channel ${channel.id}", error)
                    }
                }
            }
            JSONObject()
                .put("ok", true)
                .put("channels", channels.size)
                .put("requested", requested)
        } catch (error: Throwable) {
            Log.w(TAG, "Failed to request browsable channels", error)
            JSONObject().put("ok", false).put("error", error.message ?: "Provider error")
        }
    }

    /** The user removed a card: delete it and never reinsert this content id. */
    fun markProgramDisabled(context: Context, programId: Long): JSONObject {
        return try {
            val uri = TvContractCompat.buildPreviewProgramUri(programId)
            var internalId: String? = null
            context.contentResolver.query(uri, PreviewProgram.PROJECTION, null, null, null)?.use { cursor ->
                if (cursor.moveToNext()) {
                    internalId = PreviewProgram.fromCursor(cursor).internalProviderId
                }
            }
            val key = limited(internalId, 256)
            if (key != null) {
                val storage = prefs(context)
                val disabled = storage.getStringSet(KEY_DISABLED_PROGRAMS, emptySet())?.toMutableSet()
                    ?: mutableSetOf()
                disabled.add(key)
                storage.edit().putStringSet(KEY_DISABLED_PROGRAMS, disabled).apply()
            }
            context.contentResolver.delete(uri, null, null)
            JSONObject().put("ok", true).put("id", programId)
        } catch (error: Throwable) {
            Log.w(TAG, "Failed to remove disabled program $programId", error)
            JSONObject().put("ok", false).put("error", error.message ?: "Provider error")
        }
    }

    private fun parseChannels(root: JSONObject): List<TvChannel> {
        val array = root.optJSONArray("channels") ?: return emptyList()
        val channels = ArrayList<TvChannel>()
        for (i in 0 until array.length()) {
            val item = array.optJSONObject(i) ?: continue
            val key = limited(item.optString("key"), 64) ?: continue
            val name = limited(item.optString("name"), 128) ?: key
            val description = limited(item.optString("description"), 512)
            val appLink = limited(item.optString("appLinkIntentUri"), 512) ?: "sergplayer://home"
            val programs = LinkedHashMap<String, TvProgram>()
            val programArray = item.optJSONArray("programs") ?: JSONArray()
            for (j in 0 until programArray.length()) {
                val entry = programArray.optJSONObject(j) ?: continue
                val id = limited(entry.optString("id"), 256) ?: continue
                val title = limited(entry.optString("title"), 256) ?: continue
                val intentUri = limited(entry.optString("intentUri"), 4096) ?: continue
                if (programs.containsKey(id)) continue
                programs[id] = TvProgram(
                    internalId = id,
                    title = title,
                    description = limited(entry.optString("description"), 1024),
                    intentUri = intentUri,
                    posterUri = limited(entry.optString("posterUri"), 4096),
                    logoUri = limited(entry.optString("logoUri"), 4096),
                    live = entry.optBoolean("live", false),
                    durationMillis = safeInt(entry.opt("durationMillis")),
                    playbackPositionMillis = safeInt(entry.opt("playbackPositionMillis")),
                    weight = programs.size,
                )
            }
            channels.add(TvChannel(key, name, description, appLink, programs.values.toList()))
        }
        return channels
    }

    private fun safeInt(value: Any?): Int {
        val number = when (value) {
            is Number -> value.toLong()
            is String -> value.toLongOrNull() ?: 0L
            else -> 0L
        }
        return number.coerceIn(0, Int.MAX_VALUE.toLong()).toInt()
    }

    private fun localImageUri(context: Context, resId: Int): Uri {
        val version = try {
            @Suppress("DEPRECATION")
            context.packageManager.getPackageInfo(context.packageName, 0).versionName ?: "1"
        } catch (_: Throwable) {
            "1"
        }
        return Uri.parse("android.resource://${context.packageName}/$resId")
            .buildUpon()
            .appendQueryParameter("v", Uri.encode(version))
            .build()
    }

    private fun imageUri(context: Context, raw: String?, fallbackResId: Int): Uri {
        val value = raw?.trim().orEmpty()
        if (value.startsWith("http://", ignoreCase = true) ||
            value.startsWith("https://", ignoreCase = true) ||
            value.startsWith("android.resource://", ignoreCase = true)
        ) {
            return try {
                Uri.parse(value)
            } catch (_: Throwable) {
                localImageUri(context, fallbackResId)
            }
        }
        return localImageUri(context, fallbackResId)
    }

    private fun publish(context: Context, channels: List<TvChannel>): PublishStats {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return PublishStats(0, 0)
        }
        val storage = prefs(context)
        val disabled = storage.getStringSet(KEY_DISABLED_PROGRAMS, emptySet()) ?: emptySet()
        val existingChannels = queryChannels(context)
        val channelIds = LinkedHashMap<String, Long>()
        var programCount = 0
        var created = 0
        var defaultRequested = storage.getBoolean(KEY_DEFAULT_REQUESTED, false)

        for (channel in channels) {
            try {
                val existing = existingChannels.firstOrNull {
                    it.packageName == context.packageName && it.internalProviderId == channel.key
                }
                val channelId = if (existing != null) {
                    val values = Channel.Builder()
                        .setType(TvContractCompat.Channels.TYPE_PREVIEW)
                        .setDisplayName(channel.name)
                        .setDescription(channel.description)
                        .setAppLinkIntentUri(Uri.parse(channel.appLinkIntentUri))
                        .setInternalProviderId(channel.key)
                        .setSearchable(true)
                        .build()
                        .toContentValues()
                    context.contentResolver.update(
                        TvContractCompat.buildChannelUri(existing.id),
                        values,
                        null,
                        null,
                    )
                    existing.id
                } else {
                    val values = Channel.Builder()
                        .setType(TvContractCompat.Channels.TYPE_PREVIEW)
                        .setDisplayName(channel.name)
                        .setDescription(channel.description)
                        .setAppLinkIntentUri(Uri.parse(channel.appLinkIntentUri))
                        .setInternalProviderId(channel.key)
                        .setSearchable(true)
                        .build()
                        .toContentValues()
                    val uri = context.contentResolver.insert(
                        TvContractCompat.Channels.CONTENT_URI,
                        values,
                    ) ?: continue
                    created++
                    ContentUris.parseId(uri)
                }

                channelIds[channel.key] = channelId
                ChannelLogoUtils.storeChannelLogo(
                    context,
                    channelId,
                    localImageUri(context, R.drawable.tv_channel_logo),
                )

                if (!defaultRequested && channel.key == CHANNEL_FAVORITES && existing?.isBrowsable != true) {
                    try {
                        TvContractCompat.requestChannelBrowsable(context, channelId)
                        defaultRequested = true
                    } catch (error: Throwable) {
                        Log.w(TAG, "Default channel request failed", error)
                    }
                }

                programCount += syncPrograms(context, channelId, channel.programs, disabled)
            } catch (error: Throwable) {
                Log.w(TAG, "Failed to publish channel ${channel.key}", error)
            }
        }

        saveChannelIds(context, channelIds)
        if (defaultRequested) {
            storage.edit().putBoolean(KEY_DEFAULT_REQUESTED, true).apply()
        }
        Log.i(TAG, "Published ${channels.size} channels, $programCount programs ($created new)")
        return PublishStats(channels.size, programCount)
    }

    private fun queryChannels(context: Context): List<Channel> {
        val result = ArrayList<Channel>()
        try {
            context.contentResolver.query(
                TvContractCompat.Channels.CONTENT_URI,
                Channel.PROJECTION,
                null,
                null,
                null,
            )?.use { cursor ->
                while (cursor.moveToNext()) {
                    try {
                        result.add(Channel.fromCursor(cursor))
                    } catch (_: Throwable) {
                        // Ignore rows from other providers with an unexpected shape.
                    }
                }
            }
        } catch (error: Throwable) {
            Log.w(TAG, "Channel query failed", error)
        }
        return result
    }

    private fun queryPrograms(context: Context, channelId: Long): List<PreviewProgram> {
        val result = ArrayList<PreviewProgram>()
        try {
            context.contentResolver.query(
                TvContractCompat.PreviewPrograms.CONTENT_URI,
                PreviewProgram.PROJECTION,
                null,
                null,
                null,
            )?.use { cursor ->
                while (cursor.moveToNext()) {
                    try {
                        val program = PreviewProgram.fromCursor(cursor)
                        if (program.channelId == channelId && program.packageName == context.packageName) {
                            result.add(program)
                        }
                    } catch (_: Throwable) {
                        // Ignore rows from other providers with an unexpected shape.
                    }
                }
            }
        } catch (error: Throwable) {
            Log.w(TAG, "Program query failed", error)
        }
        return result
    }

    private fun syncPrograms(
        context: Context,
        channelId: Long,
        programs: List<TvProgram>,
        disabled: Set<String>,
    ): Int {
        val resolver = context.contentResolver
        val existing = queryPrograms(context, channelId).associateBy { it.internalProviderId.orEmpty() }
        val wanted = HashSet(programs.map { it.internalId })

        for ((internalId, program) in existing) {
            if (!wanted.contains(internalId) || disabled.contains(internalId)) {
                try {
                    resolver.delete(TvContractCompat.buildPreviewProgramUri(program.id), null, null)
                } catch (_: Throwable) {
                }
            }
        }

        var published = 0
        for (program in programs) {
            if (disabled.contains(program.internalId)) continue
            val values = programValues(context, channelId, program)
            try {
                val previous = existing[program.internalId]
                if (previous != null) {
                    resolver.update(
                        TvContractCompat.buildPreviewProgramUri(previous.id),
                        values,
                        null,
                        null,
                    )
                } else {
                    resolver.insert(TvContractCompat.PreviewPrograms.CONTENT_URI, values)
                }
                published++
            } catch (error: Throwable) {
                Log.w(TAG, "Failed to publish program ${program.internalId}", error)
            }
        }
        return published
    }

    private fun programValues(context: Context, channelId: Long, program: TvProgram) =
        PreviewProgram.Builder()
            .setChannelId(channelId)
            .setType(TvContractCompat.PreviewPrograms.TYPE_CLIP)
            .setTitle(program.title)
            .setDescription(program.description)
            .setInternalProviderId(program.internalId)
            .setIntentUri(Uri.parse(program.intentUri))
            .setPosterArtUri(imageUri(context, program.posterUri, R.drawable.tv_program_poster))
            // Movie poster (2:3 portrait) matches catalog posters and avoids the
            // heavy top/bottom crop that 16:9 causes on portrait artwork.
            .setPosterArtAspectRatio(TvContractCompat.PreviewPrograms.ASPECT_RATIO_MOVIE_POSTER)
            .setLogoUri(imageUri(context, program.logoUri, R.drawable.tv_channel_logo))
            .setLogoContentDescription(program.title)
            .setWeight(program.weight)
            .setLive(program.live)
            .setSearchable(true)
            .apply {
                if (program.durationMillis > 0) setDurationMillis(program.durationMillis)
                if (program.playbackPositionMillis > 0) {
                    setLastPlaybackPositionMillis(program.playbackPositionMillis)
                }
            }
            .build()
            .toContentValues()

    private fun saveChannelIds(context: Context, ids: Map<String, Long>) {
        val json = JSONObject()
        for ((key, id) in ids) json.put(key, id)
        prefs(context).edit().putString(KEY_CHANNEL_IDS, json.toString()).apply()
    }
}
