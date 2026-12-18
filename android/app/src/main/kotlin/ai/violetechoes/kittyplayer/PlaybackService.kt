package ai.violetechoes.kittyplayer

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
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
import androidx.media3.session.DefaultMediaNotificationProvider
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
        val provider = DefaultMediaNotificationProvider.Builder(this)
            .setNotificationId(NOTIFICATION_ID)
            .setChannelId(CHANNEL_ID)
            .setChannelName(R.string.playback_channel)
            .build()
        provider.setSmallIcon(R.drawable.ic_stat_kitty)
        setMediaNotificationProvider(provider)
        super.onCreate()
        ensureChannel()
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
                refreshCard("isPlaying")
                CoverArt.schedule(applicationContext, player)
            }

            override fun onMediaItemTransition(mediaItem: androidx.media3.common.MediaItem?, reason: Int) {
                val meta = mediaItem?.mediaMetadata
                Log.i("KittyPlayer", "item=${mediaItem?.mediaId} reason=$reason title=${meta?.title}")
                DebugLog.log(
                    applicationContext,
                    "track ${mediaItem?.mediaId} title=${meta?.title} artist=${meta?.artist}",
                )
                KittyPlayer.emit()
                refreshCard("track")
                CoverArt.schedule(applicationContext, player)
            }

            override fun onPlaybackStateChanged(playbackState: Int) {
                KittyPlayer.emit()
                if (playbackState == Player.STATE_READY) refreshCard("ready")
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
        val openApp = PendingIntent.getActivity(
            this,
            0,
            Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val session = MediaSession.Builder(this, player)
            .setSessionActivity(openApp)
            .setCallback(object : MediaSession.Callback {
                override fun onConnect(
                    session: MediaSession,
                    controller: MediaSession.ControllerInfo,
                ): MediaSession.ConnectionResult {
                    return if (accepted(session, controller)) {
                        MediaSession.ConnectionResult.AcceptedResultBuilder(session).build()
                    } else {
                        DebugLog.log(applicationContext, "rejected media controller ${controller.packageName} uid=${controller.uid}")
                        MediaSession.ConnectionResult.reject()
                    }
                }
            })
            .build()
        mediaSession = session
        KittyPlayer.attached(player, session)
        addSession(session)
        KittyPlayer.main.post(tick)
    }

    override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaSession? {
        val session = mediaSession ?: return null
        if (!accepted(session, controllerInfo)) {
            DebugLog.log(applicationContext, "rejected media session ${controllerInfo.packageName} uid=${controllerInfo.uid}")
            return null
        }
        return session
    }

    private fun accepted(session: MediaSession, controller: MediaSession.ControllerInfo): Boolean {
        val platform = session.isMediaNotificationController(controller) ||
            session.isAutomotiveController(controller) ||
            session.isAutoCompanionController(controller)
        return SessionAccess.allow(
            controller.packageName,
            packageName,
            controller.uid,
            controller.isTrusted,
            platform,
        )
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (mediaSession == null) promoteForeground("onStartCommand")
        val result = super.onStartCommand(intent, flags, startId)
        refreshCard("onStartCommand")
        return result
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        DebugLog.log(applicationContext, "onTaskRemoved playWhenReady=${mediaSession?.player?.playWhenReady}")
        val player = mediaSession?.player
        if (player == null || !player.playWhenReady || player.mediaItemCount == 0 || player.playbackState == Player.STATE_ENDED) {
            stopSelf()
        }
    }

    private fun refreshCard(reason: String) {
        val session = mediaSession ?: return
        val player = session.player
        if (player.mediaItemCount == 0 || player.playbackState == Player.STATE_IDLE) return
        val stayForeground = player.playbackState != Player.STATE_ENDED
        try {
            DebugLog.log(applicationContext, "media card $reason title=${player.mediaMetadata.title}")
            onUpdateNotification(session, stayForeground)
        } catch (error: Throwable) {
            DebugLog.log(applicationContext, "media card failed $reason ${error.javaClass.simpleName}: ${error.message}")
        }
    }

    private fun ensureChannel() {
        if (Build.VERSION.SDK_INT < 26) return
        val manager = getSystemService(NotificationManager::class.java)
        val channel = NotificationChannel(CHANNEL_ID, getString(R.string.playback_channel), NotificationManager.IMPORTANCE_DEFAULT)
        channel.setSound(null, null)
        channel.lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        channel.setShowBadge(false)
        manager.createNotificationChannel(channel)
    }

    private fun promoteForeground(reason: String) {
        ensureChannel()
        val notification = NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("PAW Player")
            .setContentText("Playing")
            .setSmallIcon(R.drawable.ic_stat_kitty)
            .setOngoing(true)
            .setCategory(Notification.CATEGORY_TRANSPORT)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .build()
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
            } else {
                startForeground(NOTIFICATION_ID, notification)
            }
            DebugLog.log(applicationContext, "startForeground ok from $reason")
        } catch (error: Exception) {
            DebugLog.log(applicationContext, "startForeground FAILED from $reason ${error.javaClass.simpleName}: ${error.message}")
            if (error.javaClass.name.endsWith("ForegroundServiceStartNotAllowedException")) return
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

    companion object {
        const val CHANNEL_ID = "kitty_playback_media"
        const val NOTIFICATION_ID = 41
    }
}
