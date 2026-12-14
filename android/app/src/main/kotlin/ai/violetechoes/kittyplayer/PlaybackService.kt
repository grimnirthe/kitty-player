package ai.violetechoes.kittyplayer

import android.content.Intent
import androidx.annotation.OptIn
import android.util.Log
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
                Log.e("KittyPlayer", "playback failed at ${player.currentPosition}ms", error)
                KittyPlayer.emit()
            }
        })
        val session = MediaSession.Builder(this, player).build()
        mediaSession = session
        KittyPlayer.attached(player, session)
        KittyPlayer.main.post(tick)
    }

    override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaSession? = mediaSession

    override fun onTaskRemoved(rootIntent: Intent?) {
        val player = mediaSession?.player
        if (player == null || !player.playWhenReady || player.mediaItemCount == 0 || player.playbackState == Player.STATE_ENDED) {
            stopSelf()
        }
    }

    override fun onDestroy() {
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
