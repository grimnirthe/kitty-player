package ai.violetechoes.kittyplayer

import android.app.Activity
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.MediaMetadataRetriever
import android.net.Uri
import androidx.annotation.OptIn
import androidx.documentfile.provider.DocumentFile
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import kotlin.concurrent.thread
import kotlin.math.max
import kotlin.math.roundToInt

@OptIn(UnstableApi::class)
@CapacitorPlugin(
    name = "KittyPlayback",
    permissions = [
        Permission(
            strings = [android.Manifest.permission.POST_NOTIFICATIONS],
            alias = "notifications",
        ),
    ],
)
class KittyPlaybackPlugin : Plugin() {
    private var pendingQueue: PluginCall? = null

    override fun load() {
        KittyPlayer.notifier = { event, data -> notifyListeners(event, data) }
    }

    @PluginMethod
    fun pickFolder(call: PluginCall) {
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).apply {
            addFlags(
                Intent.FLAG_GRANT_READ_URI_PERMISSION or
                    Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION or
                    Intent.FLAG_GRANT_PREFIX_URI_PERMISSION,
            )
        }
        startActivityForResult(call, intent, "folderPicked")
    }

    @ActivityCallback
    private fun folderPicked(call: PluginCall, result: androidx.activity.result.ActivityResult) {
        if (result.resultCode != Activity.RESULT_OK) {
            call.resolve(JSObject().put("cancelled", true))
            return
        }
        val uri = result.data?.data
        if (uri == null) {
            call.resolve(JSObject().put("cancelled", true))
            return
        }
        try {
            context.contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
        } catch (_: SecurityException) {
            call.reject("Could not keep permission for that folder")
            return
        }
        val appContext = context
        thread {
            val tracks = scanTree(appContext, uri)
            val list = JSArray()
            for (track in tracks) list.put(track)
            val payload = JSObject()
            payload.put("cancelled", false)
            payload.put("tracks", list)
            call.resolve(payload)
        }
    }

    @PluginMethod
    fun setQueue(call: PluginCall) {
        if (android.os.Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") != PermissionState.GRANTED) {
            pendingQueue = call
            requestPermissionForAlias("notifications", call, "notificationsDone")
            return
        }
        applyQueue(call)
    }

    @PermissionCallback
    private fun notificationsDone(call: PluginCall) {
        val queued = pendingQueue ?: call
        pendingQueue = null
        applyQueue(queued)
    }

    private fun applyQueue(call: PluginCall) {
        val rows = call.getArray("tracks")
        if (rows == null) {
            call.reject("Missing tracks")
            return
        }
        val items = ArrayList<MediaItem>(rows.length())
        for (i in 0 until rows.length()) {
            val row = rows.get(i)
            if (row !is JSONObject) continue
            val uri = row.optString("uri")
            if (uri.isEmpty()) continue
            val meta = MediaMetadata.Builder()
                .setTitle(row.optString("title"))
                .setArtist(row.optString("artist"))
                .setAlbumTitle(row.optString("album"))
            val artPath = row.optString("artworkPath")
            if (artPath.isNotEmpty()) {
                val file = File(artPath)
                if (file.isFile && file.length() in 1..2_000_000) {
                    meta.setArtworkData(file.readBytes(), MediaMetadata.PICTURE_TYPE_FRONT_COVER)
                }
            }
            items.add(
                MediaItem.Builder()
                    .setUri(uri)
                    .setMediaId(row.optString("id"))
                    .setMediaMetadata(meta.build())
                    .build(),
            )
        }
        val index = call.data.optInt("index", 0).coerceIn(0, (items.size - 1).coerceAtLeast(0))
        val position = call.data.optLong("positionMs", 0L)
        val play = call.data.optBoolean("play", true)
        KittyPlayer.whenReady(context) {
            val player = KittyPlayer.player
            if (player == null) {
                call.reject("Player did not start")
                return@whenReady
            }
            if (items.isEmpty()) {
                player.pause()
                player.clearMediaItems()
                call.resolve()
                return@whenReady
            }
            player.setMediaItems(items, index, position.coerceAtLeast(0))
            player.prepare()
            player.playWhenReady = play
            if (play) player.play() else player.pause()
            KittyPlayer.emit()
            call.resolve()
        }
    }

    @PluginMethod
    fun play(call: PluginCall) {
        KittyPlayer.whenReady(context) {
            KittyPlayer.player?.play()
            KittyPlayer.emit()
            call.resolve()
        }
    }

    @PluginMethod
    fun pause(call: PluginCall) {
        KittyPlayer.main.post {
            KittyPlayer.player?.pause()
            KittyPlayer.emit()
            call.resolve()
        }
    }

    @PluginMethod
    fun next(call: PluginCall) {
        KittyPlayer.main.post {
            KittyPlayer.player?.seekToNext()
            KittyPlayer.player?.play()
            KittyPlayer.emit()
            call.resolve()
        }
    }

    @PluginMethod
    fun previous(call: PluginCall) {
        KittyPlayer.main.post {
            val player = KittyPlayer.player
            if (player != null && player.currentPosition > 3000) player.seekTo(0)
            else player?.seekToPrevious()
            player?.play()
            KittyPlayer.emit()
            call.resolve()
        }
    }

    @PluginMethod
    fun seek(call: PluginCall) {
        val position = call.data.optLong("positionMs", 0L)
        KittyPlayer.main.post {
            KittyPlayer.player?.seekTo(position.coerceAtLeast(0))
            KittyPlayer.emit()
            call.resolve()
        }
    }

    @PluginMethod
    fun setVolume(call: PluginCall) {
        val volume = call.data.optDouble("volume", 1.0).toFloat()
        KittyPlayer.main.post {
            KittyPlayer.player?.volume = volume.coerceIn(0f, 1f)
            call.resolve()
        }
    }

    @PluginMethod
    fun setRepeat(call: PluginCall) {
        val mode = call.getString("mode", "off")
        KittyPlayer.main.post {
            KittyPlayer.player?.repeatMode = when (mode) {
                "one" -> Player.REPEAT_MODE_ONE
                "all" -> Player.REPEAT_MODE_ALL
                else -> Player.REPEAT_MODE_OFF
            }
            call.resolve()
        }
    }

    @PluginMethod
    fun stop(call: PluginCall) {
        KittyPlayer.main.post {
            val player = KittyPlayer.player
            player?.pause()
            player?.clearMediaItems()
            KittyPlayer.emit()
            call.resolve()
        }
    }

    private fun scanTree(appContext: android.content.Context, tree: Uri): List<JSObject> {
        val root = DocumentFile.fromTreeUri(appContext, tree) ?: return emptyList()
        val found = ArrayList<DocumentFile>()
        walk(root, found)
        val out = ArrayList<JSObject>(found.size)
        for (file in found) {
            val uri = file.uri
            val name = file.name ?: continue
            val row = JSObject()
            row.put("uri", uri.toString())
            row.put("name", name)
            row.put("size", file.length().coerceAtLeast(0))
            row.put("title", "")
            row.put("artist", "")
            row.put("album", "")
            row.put("durationMs", 0)
            row.put("artworkPath", "")
            val retriever = MediaMetadataRetriever()
            try {
                retriever.setDataSource(appContext, uri)
                row.put("title", retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_TITLE) ?: "")
                row.put("artist", retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ARTIST) ?: "")
                row.put("album", retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ALBUM) ?: "")
                val duration = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L
                row.put("durationMs", duration)
                val picture = retriever.embeddedPicture
                if (picture != null) {
                    val path = writeArtwork(appContext, uri.toString(), picture)
                    if (path != null) row.put("artworkPath", path)
                }
            } catch (_: RuntimeException) {
                // A file the phone cannot read is skipped by the player later.
            } finally {
                try {
                    retriever.release()
                } catch (_: RuntimeException) {
                    // Already closed.
                }
            }
            out.add(row)
        }
        return out
    }

    private fun walk(doc: DocumentFile, out: MutableList<DocumentFile>) {
        if (doc.isDirectory) {
            val children = doc.listFiles() ?: return
            for (child in children) walk(child, out)
            return
        }
        if (isAudio(doc)) out.add(doc)
    }

    private fun isAudio(doc: DocumentFile): Boolean {
        val mime = doc.type ?: ""
        if (mime.startsWith("audio/")) return true
        val name = doc.name?.lowercase() ?: return false
        return name.endsWith(".mp3") || name.endsWith(".wav") || name.endsWith(".m4a") ||
            name.endsWith(".aac") || name.endsWith(".flac") || name.endsWith(".ogg") ||
            name.endsWith(".opus") || name.endsWith(".aiff") || name.endsWith(".aif")
    }

    private fun writeArtwork(appContext: android.content.Context, key: String, bytes: ByteArray): String? {
        val bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.size) ?: return null
        val longest = max(bitmap.width, bitmap.height).coerceAtLeast(1)
        val scaled = if (longest > 512) {
            val ratio = 512f / longest
            Bitmap.createScaledBitmap(bitmap, (bitmap.width * ratio).roundToInt().coerceAtLeast(1), (bitmap.height * ratio).roundToInt().coerceAtLeast(1), true)
        } else {
            bitmap
        }
        val dir = File(appContext.cacheDir, "kitty-art")
        dir.mkdirs()
        val file = File(dir, key.hashCode().toUInt().toString() + ".jpg")
        FileOutputStream(file).use { scaled.compress(Bitmap.CompressFormat.JPEG, 82, it) }
        if (scaled !== bitmap) bitmap.recycle()
        return file.absolutePath
    }
}
