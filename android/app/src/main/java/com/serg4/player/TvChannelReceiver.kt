package com.serg4.player

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log
import androidx.tvprovider.media.tv.TvContractCompat

/** Handles Android TV home screen events for the app's channels. */
class TvChannelReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        when (intent.action) {
            // Sent after install/update: restore the default channel before the
            // user opens the app so it is already on the home screen.
            TvContractCompat.ACTION_INITIALIZE_PROGRAMS -> {
                val result = TvChannelPublisher.publishCached(context)
                Log.i("TvChannelReceiver", "INITIALIZE_PROGRAMS: $result")
            }

            // The user removed a card from a channel. Do not reinsert it later.
            TvContractCompat.ACTION_PREVIEW_PROGRAM_BROWSABLE_DISABLED -> {
                val programId = intent.getLongExtra(TvContractCompat.EXTRA_PREVIEW_PROGRAM_ID, -1L)
                if (programId > 0) {
                    val result = TvChannelPublisher.markProgramDisabled(context, programId)
                    Log.i("TvChannelReceiver", "Program $programId disabled: $result")
                }
            }
        }
    }
}
