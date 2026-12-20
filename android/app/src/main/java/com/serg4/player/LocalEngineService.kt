package com.serg4.player

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Binder
import android.os.Build
import android.os.IBinder

object EngineHostHolder {
    @Volatile
    private var instance: NodeServiceHost? = null

    @Synchronized
    fun ensureStarted(context: android.content.Context): NodeServiceHost {
        val current = instance
        if (current != null && current.isAlive()) {
            return current
        }
        try {
            current?.stop()
        } catch (_: Throwable) {
        }
        val next = NodeServiceHost(context.applicationContext)
        next.start()
        instance = next
        return next
    }

    @Synchronized
    fun stop() {
        val current = instance
        instance = null
        try {
            current?.stop()
        } catch (_: Throwable) {
        }
    }
}

class LocalEngineService : Service() {
    inner class LocalBinder : Binder() {
        fun getService(): LocalEngineService = this@LocalEngineService
    }

    private val binder = LocalBinder()
    lateinit var nodeHost: NodeServiceHost
        private set

    override fun onCreate() {
        super.onCreate()
        startForegroundNotification()
        nodeHost = EngineHostHolder.ensureStarted(applicationContext)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        return START_STICKY
    }

    override fun onBind(intent: Intent?): IBinder = binder

    override fun onDestroy() {
        super.onDestroy()
    }

    private fun startForegroundNotification() {
        val channelId = "sergplayer_engine"
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                channelId,
                "sergPlayer Engine",
                NotificationManager.IMPORTANCE_LOW
            )
            val nm = getSystemService(NotificationManager::class.java)
            nm?.createNotificationChannel(channel)
        }
        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(this, channelId)
        } else {
            @Suppress("DEPRECATION")
            Notification.Builder(this)
        }
        val notification = builder
            .setContentTitle("sergPlayer")
            .setContentText("Локальный сервис и торрент-движок активны")
            .setSmallIcon(android.R.drawable.stat_sys_download_done)
            .build()
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(101, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
            } else {
                startForeground(101, notification)
            }
        } catch (_: Throwable) {
        }
    }
}
