package ai.violetechoes.kittyplayer

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.util.Log
import androidx.annotation.OptIn
import androidx.core.app.NotificationCompat
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaSessionService

/**
 * Foreground media service. Lock-screen, notification, and Bluetooth
 * controls talk to this session, not to the WebView.
 */
@OptIn(UnstableApi::class)
class PlaybackService : MediaSessionService() {
    private var mediaSession: MediaSession? = null
    private val tick = object : Runnable {
        override fun run() {
            KittyPlayer.emit()
            KittyPlayer.main.postDelayed(this, 1000)
        }
    }

    override fun onCreate() {
        super.onCreate()
        promoteForeground("onCreate")
        val appContext = applicationContext
        val dataSourceFactory = DataSource.Factory { SafDataSource(appContext.contentResolver) }
        val player = ExoPlayer.Builder(this)
            .setMediaSourceFactory(DefaultMediaSourceFactory(this).setDataSourceFactory(dataSourceFactory))
            .build()
        player.setAudioAttributes(
            AudioAttributes.Builder()
                .setUsage(C.USAGE_MEDIA)
                .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC)
                .build(),
            true,
        )
        player.setHandleAudioBecomingNoisy(true)
        player.setWakeMode(C.WAKE_MODE_LOCAL)
        player.addListener(object : Player.Listener {
            override fun onIsPlayingChanged(isPlaying: Boolean) {
                DebugLog.log(
                    applicationContext,
                    "isPlaying=$isPlaying state=${player.playbackState} suppression=${player.playbackSuppressionReason} pos=${player.currentPosition}",
                )
                Log.i("KittyPlayer", "isPlaying=$isPlaying state=${player.playbackState} pos=${player.currentPosition}")
                KittyPlayer.emit()
            }

            override fun onMediaItemTransition(mediaItem: androidx.media3.common.MediaItem?, reason: Int) {
                Log.i("KittyPlayer", "item=${mediaItem?.mediaId} reason=$reason")
                KittyPlayer.emit()
            }

            override fun onPlaybackStateChanged(playbackState: Int) {
                KittyPlayer.emit()
            }

            override fun onPlayerError(error: PlaybackException) {
                DebugLog.log(
                    applicationContext,
                    "player error at ${player.currentPosition}ms ${error.errorCodeName}: ${error.message}",
                )
                Log.e("KittyPlayer", "playback failed at ${player.currentPosition}ms", error)
                KittyPlayer.emit()
            }
        })
        val session = MediaSession.Builder(this, player)
            .setCallback(object : MediaSession.Callback {
                override fun onConnect(
                    session: MediaSession,
                    controller: MediaSession.ControllerInfo,
                ): MediaSession.ConnectionResult {
                    val platform = session.isMediaNotificationController(controller) ||
                        session.isAutomotiveController(controller) ||
                        session.isAutoCompanionController(controller)
                    return if (SessionAccess.allow(controller.packageName, packageName, controller.isTrusted, platform)) {
                        MediaSession.ConnectionResult.AcceptedResultBuilder(session).build()
                    } else {
                        DebugLog.log(applicationContext, "rejected media controller ${controller.packageName}")
                        MediaSession.ConnectionResult.reject()
                    }
                }
            })
            .build()
        mediaSession = session
        KittyPlayer.attached(player, session)
        KittyPlayer.main.post(tick)
    }

    override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaSession? {
        val session = mediaSession ?: return null
        val platform = session.isMediaNotificationController(controllerInfo) ||
            session.isAutomotiveController(controllerInfo) ||
            session.isAutoCompanionController(controllerInfo)
        if (!SessionAccess.allow(controllerInfo.packageName, packageName, controllerInfo.isTrusted, platform)) {
            DebugLog.log(applicationContext, "rejected media session ${controllerInfo.packageName}")
            return null
        }
        return session
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        promoteForeground("onStartCommand")
        return super.onStartCommand(intent, flags, startId)
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        DebugLog.log(applicationContext, "onTaskRemoved playWhenReady=${mediaSession?.player?.playWhenReady}")
        val player = mediaSession?.player
        if (player == null || !player.playWhenReady || player.mediaItemCount == 0 || player.playbackState == Player.STATE_ENDED) {
            stopSelf()
        }
    }

    private fun promoteForeground(reason: String) {
        val manager = getSystemService(NotificationManager::class.java)
        if (Build.VERSION.SDK_INT >= 26) {
            val channel = NotificationChannel("kitty_playback", "Playback", NotificationManager.IMPORTANCE_LOW)
            channel.setSound(null, null)
            manager.createNotificationChannel(channel)
        }
        val notification = NotificationCompat.Builder(this, "kitty_playback")
            .setContentTitle("Kitty Player")
            .setContentText("Playing")
            .setSmallIcon(R.drawable.ic_stat_kitty)
            .setOngoing(true)
            .setCategory(Notification.CATEGORY_SERVICE)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .build()
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                startForeground(41, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
            } else {
                startForeground(41, notification)
            }
            DebugLog.log(applicationContext, "startForeground ok from $reason")
        } catch (error: Exception) {
            DebugLog.log(applicationContext, "startForeground FAILED from $reason ${error.javaClass.simpleName}: ${error.message}")
            throw error
        }
    }

    override fun onDestroy() {
        DebugLog.log(applicationContext, "service onDestroy release player")
        KittyPlayer.main.removeCallbacks(tick)
        KittyPlayer.cleared()
        mediaSession?.run {
            player.release()
            release()
        }
        mediaSession = null
        super.onDestroy()
    }
}
