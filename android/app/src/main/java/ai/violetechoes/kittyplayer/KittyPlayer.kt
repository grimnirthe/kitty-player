package ai.violetechoes.kittyplayer

import android.content.Context
import android.content.Intent
import android.os.Handler
import android.os.Looper
import androidx.core.content.ContextCompat
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.session.MediaSession
import com.getcapacitor.JSObject

/**
 * The one ExoPlayer shared by the foreground service and the web UI bridge.
 * Commands always hop to the main thread. The service keeps playing after
 * the screen turns off.
 */
object KittyPlayer {
    val main: Handler = Handler(Looper.getMainLooper())
    var player: ExoPlayer? = null
    var session: MediaSession? = null
    var notifier: ((String, JSObject) -> Unit)? = null

    private val waiting = mutableListOf<() -> Unit>()

    fun whenReady(context: Context, block: () -> Unit) {
        main.post {
            if (player != null) {
                block()
                return@post
            }
            waiting.add(block)
            ContextCompat.startForegroundService(context, Intent(context, PlaybackService::class.java))
        }
    }

    fun attached(exo: ExoPlayer, mediaSession: MediaSession) {
        player = exo
        session = mediaSession
        val pending = waiting.toList()
        waiting.clear()
        pending.forEach { it() }
        emit()
    }

    fun cleared() {
        player = null
        session = null
    }

    fun emit() {
        val exo = player ?: return
        val state = JSObject()
        val ended = exo.playbackState == Player.STATE_ENDED
        state.put("playing", exo.isPlaying)
        state.put("ended", ended)
        state.put("index", exo.currentMediaItemIndex.coerceAtLeast(0))
        state.put("positionMs", exo.currentPosition.coerceAtLeast(0))
        state.put("durationMs", if (exo.duration > 0) exo.duration else 0)
        state.put("mediaId", exo.currentMediaItem?.mediaId ?: "")
        notifier?.invoke("state", state)
    }
}
