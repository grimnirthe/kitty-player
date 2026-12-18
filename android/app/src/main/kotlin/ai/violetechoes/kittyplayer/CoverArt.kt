package ai.violetechoes.kittyplayer

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.MediaMetadataRetriever
import android.net.Uri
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
    private const val MAX_SOURCE_BYTES = 8_000_000
    private const val PATH_KEY = "artworkPath"
    private const val URI_KEY = "audioUri"
    private val ticket = AtomicInteger()
    private val decodeLock = Any()

    fun extrasFor(path: String, audioUri: String): Bundle? {
        if (path.isBlank() && audioUri.isBlank()) return null
        return Bundle().apply {
            if (path.isNotBlank()) putString(PATH_KEY, path)
            if (audioUri.isNotBlank()) putString(URI_KEY, audioUri)
        }
    }

    /** One thumbnail on disk. A bad or huge picture is skipped. */
    fun ensureCached(context: Context, audioUri: String, key: String): String? = synchronized(decodeLock) {
        try {
            val dir = File(context.cacheDir, "kitty-art")
            if (!dir.exists() && !dir.mkdirs()) return null
            val file = File(dir, safeName(key))
            if (file.isFile && file.length() in 1..MAX_BYTES) return file.absolutePath
            if (file.exists()) file.delete()
            val picture = embeddedPicture(context, audioUri) ?: return null
            val small = shrinkBytes(picture) ?: return null
            file.writeBytes(small)
            file.absolutePath
        } catch (error: Throwable) {
            DebugLog.log(context, "cover skipped ${error.javaClass.simpleName}: ${error.message}")
            null
        }
    }

    fun schedule(context: Context, player: ExoPlayer) {
        val index = player.currentMediaItemIndex
        if (index < 0 || index >= player.mediaItemCount) return
        val item = player.getMediaItemAt(index)
        if (item.mediaMetadata.artworkData != null) return
        val path = item.mediaMetadata.extras?.getString(PATH_KEY).orEmpty()
        val audioUri = item.mediaMetadata.extras?.getString(URI_KEY).orEmpty()
        if (path.isBlank() && audioUri.isBlank()) return
        val mediaId = item.mediaId
        val appContext = context.applicationContext
        val token = ticket.incrementAndGet()
        thread(name = "paw-art", isDaemon = true) {
            val bytes = try {
                synchronized(decodeLock) {
                    when {
                        path.isNotBlank() && File(path).isFile -> shrink(path)
                        audioUri.isNotBlank() -> embeddedPicture(appContext, audioUri)?.let { shrinkBytes(it) }
                        else -> null
                    }
                }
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

    private fun embeddedPicture(context: Context, audioUri: String): ByteArray? {
        if (audioUri.isBlank()) return null
        val retriever = MediaMetadataRetriever()
        try {
            retriever.setDataSource(context, Uri.parse(audioUri))
            val picture = retriever.embeddedPicture ?: return null
            if (picture.size !in 1..MAX_SOURCE_BYTES) return null
            return picture
        } catch (error: Throwable) {
            DebugLog.log(context, "cover tag skipped ${error.javaClass.simpleName}")
            return null
        } finally {
            try {
                retriever.release()
            } catch (_: RuntimeException) {
                // Already closed.
            }
        }
    }

    private fun safeName(key: String): String {
        val cleaned = key.trim().ifBlank { "cover" }.replace(Regex("[^A-Za-z0-9._-]"), "_")
        return cleaned.take(80) + ".jpg"
    }

    fun shrink(path: String): ByteArray? {
        val file = File(path)
        if (!file.isFile || file.length() !in 1..MAX_SOURCE_BYTES) return null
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

    fun shrinkBytes(source: ByteArray): ByteArray? {
        if (source.size !in 1..MAX_SOURCE_BYTES) return null
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(source, 0, source.size, bounds)
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null
        var sample = 1
        val longest = max(bounds.outWidth, bounds.outHeight)
        while (longest / sample > MAX_EDGE) sample *= 2
        val bitmap = BitmapFactory.decodeByteArray(
            source,
            0,
            source.size,
            BitmapFactory.Options().apply { inSampleSize = sample },
        ) ?: return null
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
