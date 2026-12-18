package ai.violetechoes.kittyplayer

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.os.Bundle
import androidx.annotation.OptIn
import androidx.media3.common.MediaMetadata
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.concurrent.atomic.AtomicInteger
import kotlin.concurrent.thread
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * Cover art for the lock screen is one small picture for the song that is playing.
 * Putting a picture on every song in a long queue crashes the phone.
 */
@OptIn(UnstableApi::class)
object CoverArt {
    const val MAX_EDGE = 256
    private const val MAX_BYTES = 48 * 1024
    private const val PATH_KEY = "artworkPath"
    private val ticket = AtomicInteger()

    fun extrasFor(path: String): Bundle? {
        if (path.isBlank()) return null
        return Bundle().apply { putString(PATH_KEY, path) }
    }

    fun schedule(context: Context, player: ExoPlayer) {
        val index = player.currentMediaItemIndex
        if (index < 0 || index >= player.mediaItemCount) return
        val item = player.getMediaItemAt(index)
        if (item.mediaMetadata.artworkData != null) return
        val path = item.mediaMetadata.extras?.getString(PATH_KEY).orEmpty()
        if (path.isBlank()) return
        val mediaId = item.mediaId
        val appContext = context.applicationContext
        val token = ticket.incrementAndGet()
        thread(name = "paw-art", isDaemon = true) {
            val bytes = try {
                shrink(path)
            } catch (error: Throwable) {
                DebugLog.log(appContext, "artwork read failed ${error.javaClass.simpleName}: ${error.message}")
                null
            } ?: return@thread
            KittyPlayer.main.post {
                if (ticket.get() != token) return@post
                val exo = KittyPlayer.player ?: return@post
                if (exo.currentMediaItem?.mediaId != mediaId) return@post
                try {
                    val current = exo.currentMediaItem ?: return@post
                    val at = exo.currentMediaItemIndex
                    val position = exo.currentPosition
                    val updated = current.buildUpon()
                        .setMediaMetadata(
                            current.mediaMetadata.buildUpon()
                                .setArtworkData(bytes, MediaMetadata.PICTURE_TYPE_FRONT_COVER)
                                .build(),
                        )
                        .build()
                    exo.replaceMediaItem(at, updated)
                    if (exo.currentMediaItem?.mediaId == mediaId && abs(exo.currentPosition - position) > 2000) {
                        exo.seekTo(position)
                    }
                    DebugLog.log(appContext, "artwork attached ${bytes.size} bytes for $mediaId")
                } catch (error: Throwable) {
                    DebugLog.log(appContext, "artwork attach failed ${error.javaClass.simpleName}: ${error.message}")
                }
            }
        }
    }

    fun shrink(path: String): ByteArray? {
        val file = File(path)
        if (!file.isFile || file.length() !in 1..8_000_000) return null
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(path, bounds)
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null
        var sample = 1
        val longest = max(bounds.outWidth, bounds.outHeight)
        while (longest / sample > MAX_EDGE) sample *= 2
        val bitmap = BitmapFactory.decodeFile(path, BitmapFactory.Options().apply { inSampleSize = sample }) ?: return null
        val edge = max(bitmap.width, bitmap.height).coerceAtLeast(1)
        val scaled = if (edge > MAX_EDGE) {
            val ratio = MAX_EDGE.toFloat() / edge
            Bitmap.createScaledBitmap(
                bitmap,
                (bitmap.width * ratio).roundToInt().coerceAtLeast(1),
                (bitmap.height * ratio).roundToInt().coerceAtLeast(1),
                true,
            )
        } else {
            bitmap
        }
        var quality = 80
        var bytes = compress(scaled, quality)
        while (bytes.size > MAX_BYTES && quality > 40) {
            quality -= 15
            bytes = compress(scaled, quality)
        }
        if (scaled !== bitmap) bitmap.recycle()
        return bytes.takeIf { it.isNotEmpty() && it.size <= MAX_BYTES }
    }

    private fun compress(bitmap: Bitmap, quality: Int): ByteArray {
        val out = ByteArrayOutputStream()
        bitmap.compress(Bitmap.CompressFormat.JPEG, quality, out)
        return out.toByteArray()
    }
}
