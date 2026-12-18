package ai.violetechoes.kittyplayer

import android.app.Activity
import android.content.Intent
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
import kotlin.concurrent.thread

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
        startActivityForResult(call, treeIntent(), "folderPicked")
    }

    @PluginMethod
    fun pickAlbumFolders(call: PluginCall) {
        startActivityForResult(call, treeIntent(), "albumFoldersPicked")
    }

    private fun treeIntent(): Intent {
        return Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).apply {
            addFlags(
                Intent.FLAG_GRANT_READ_URI_PERMISSION or
                    Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION or
                    Intent.FLAG_GRANT_PREFIX_URI_PERMISSION,
            )
        }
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
            context.getSharedPreferences("kitty-player", android.content.Context.MODE_PRIVATE)
                .edit()
                .putString("folderUri", uri.toString())
                .apply()
            DebugLog.log(context, "folder permission saved")
        } catch (error: SecurityException) {
            DebugLog.log(context, "folder permission FAILED ${error.message}")
            call.reject("Could not keep permission for that folder")
            return
        }
        val appContext = context
        thread {
            val tracks = try {
                scanTree(appContext, uri)
            } catch (error: Exception) {
                DebugLog.crash(appContext, Thread.currentThread(), error)
                call.reject("Could not read that folder")
                return@thread
            }
            val list = JSArray()
            for (track in tracks) list.put(track)
            val payload = JSObject()
            payload.put("cancelled", false)
            payload.put("tracks", list)
            call.resolve(payload)
        }
    }

    @ActivityCallback
    private fun albumFoldersPicked(call: PluginCall, result: androidx.activity.result.ActivityResult) {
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
        } catch (error: SecurityException) {
            DebugLog.log(context, "playlist folder permission FAILED ${error.message}")
            call.reject("Could not keep permission for that folder")
            return
        }
        val appContext = context
        thread {
            val tracks = try {
                scanTree(appContext, uri)
            } catch (error: Exception) {
                DebugLog.crash(appContext, Thread.currentThread(), error)
                call.reject("Could not read that folder")
                return@thread
            }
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
        if (needsNotificationPrompt()) {
            pendingQueue = call
            context.getSharedPreferences("kitty-player", android.content.Context.MODE_PRIVATE)
                .edit()
                .putBoolean("notificationsAsked", true)
                .apply()
            requestPermissionForAlias("notifications", call, "notificationsDone")
            return
        }
        applyQueue(call)
    }

    private fun needsNotificationPrompt(): Boolean {
        if (android.os.Build.VERSION.SDK_INT < 33) return false
        if (getPermissionState("notifications") == PermissionState.GRANTED) return false
        val asked = context.getSharedPreferences("kitty-player", android.content.Context.MODE_PRIVATE)
            .getBoolean("notificationsAsked", false)
        return !asked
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
        try {
            for (i in 0 until rows.length()) {
                val row = rows.get(i)
                if (row !is JSONObject) continue
                val uri = row.optString("uri")
                if (uri.isEmpty()) continue
                val fileName = row.optString("fileName").ifBlank { uri.substringAfterLast('/') }
                val meta = MediaMetadata.Builder()
                    .setTitle(NowPlayingText.clip(NowPlayingText.title(row.optString("title"), fileName)))
                    .setArtist(NowPlayingText.clip(row.optString("artist")))
                    .setAlbumTitle(NowPlayingText.clip(row.optString("album")))
                val durationMs = row.optLong("durationMs", 0L)
                if (durationMs > 0) meta.setDurationMs(durationMs)
                // The picture stays a path. One small cover is made later for the playing song only.
                CoverArt.extrasFor(row.optString("artworkPath"), uri)?.let { meta.setExtras(it) }
                items.add(
                    MediaItem.Builder()
                        .setUri(uri)
                        .setMediaId(row.optString("id"))
                        .setMediaMetadata(meta.build())
                        .build(),
                )
            }
        } catch (error: Throwable) {
            DebugLog.log(context, "setQueue list failed ${error.javaClass.simpleName}: ${error.message}")
            call.reject("Could not start playback")
            return
        }
        val index = call.data.optInt("index", 0).coerceIn(0, (items.size - 1).coerceAtLeast(0))
        val position = call.data.optLong("positionMs", 0L)
        val play = call.data.optBoolean("play", true)
        val userSeek = call.data.optBoolean("userSeek", false)
        val reason = call.getString("reason") ?: "setQueue"
        DebugLog.log(context, "setQueue reason=$reason index=$index position=$position play=$play count=${items.size}")
        KittyPlayer.whenReady(context) {
            try {
                val player = KittyPlayer.player
                if (player == null) {
                    DebugLog.log(context, "setQueue aborted: player missing")
                    call.reject("Player did not start")
                    return@whenReady
                }
                if (items.isEmpty()) {
                    DebugLog.log(context, "setQueue pause+clear because the list was empty ($reason)")
                    player.pause()
                    player.clearMediaItems()
                    call.resolve()
                    return@whenReady
                }
                val same = player.mediaItemCount == items.size && items.indices.all { i ->
                    player.getMediaItemAt(i).mediaId == items[i].mediaId
                }
                val replace = QueueCommands.shouldReplaceMediaItems(
                    same,
                    index,
                    player.currentMediaItemIndex,
                    position,
                    player.currentPosition,
                    userSeek,
                )
                if (replace) {
                    DebugLog.log(context, "setQueue replace items ($reason)")
                    player.setMediaItems(items, index, position.coerceAtLeast(0))
                    player.prepare()
                } else {
                    DebugLog.log(context, "setQueue kept the current song at ${player.currentPosition}ms ($reason)")
                }
                player.playWhenReady = play
                if (play) player.play() else {
                    DebugLog.log(context, "setQueue pause ($reason)")
                    player.pause()
                }
                CoverArt.schedule(context, player)
                KittyPlayer.emit()
                call.resolve()
            } catch (error: Throwable) {
                DebugLog.log(context, "setQueue failed ${error.javaClass.simpleName}: ${error.message}")
                call.reject("Could not start playback")
            }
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
        val reason = call.getString("reason") ?: "pause"
        DebugLog.log(context, "pause ($reason)")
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
        val reason = call.getString("reason") ?: "stop"
        DebugLog.log(context, "stop ($reason)")
        KittyPlayer.main.post {
            val player = KittyPlayer.player
            player?.pause()
            player?.clearMediaItems()
            KittyPlayer.emit()
            call.resolve()
        }
    }

    @PluginMethod
    fun playerAlive(call: PluginCall) {
        call.resolve(JSObject().put("alive", KittyPlayer.player != null))
    }

    @PluginMethod
    fun debugLog(call: PluginCall) {
        val line = call.getString("line")
        if (!line.isNullOrBlank()) DebugLog.log(context, line)
        call.resolve()
    }

    @PluginMethod
    fun copyDebugLog(call: PluginCall) {
        call.resolve(JSObject().put("text", DebugLog.text(context)))
    }

    @PluginMethod
    fun lastCrash(call: PluginCall) {
        call.resolve(JSObject().put("text", DebugLog.lastCrash(context)))
    }

    @PluginMethod
    fun ensureCover(call: PluginCall) {
        val uri = call.getString("uri").orEmpty()
        val key = call.getString("key").orEmpty().ifBlank { uri }
        if (uri.isBlank()) {
            call.resolve(JSObject().put("artworkPath", ""))
            return
        }
        val appContext = context.applicationContext
        thread(name = "paw-cover", isDaemon = true) {
            val path = CoverArt.ensureCached(appContext, uri, key).orEmpty()
            call.resolve(JSObject().put("artworkPath", path))
        }
    }

    private fun scanTree(appContext: android.content.Context, tree: Uri): List<JSObject> {
        val root = DocumentFile.fromTreeUri(appContext, tree) ?: return emptyList()
        val found = ArrayList<Placed>()
        val rootName = root.name?.takeIf { it.isNotBlank() } ?: "Folder"
        collectAudio(root, rootName, found)
        val out = ArrayList<JSObject>(found.size)
        for (placed in found) {
            val file = placed.file
            val uri = file.uri
            val name = file.name ?: continue
            val row = JSObject()
            row.put("uri", uri.toString())
            row.put("name", name)
            row.put("size", file.length().coerceAtLeast(0))
            row.put("title", "")
            row.put("artist", "")
            row.put("album", "")
            row.put("genre", "")
            row.put("durationMs", 0)
            row.put("artworkPath", "")
            row.put("folder", placed.folder)
            val retriever = MediaMetadataRetriever()
            try {
                retriever.setDataSource(appContext, uri)
                row.put("title", retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_TITLE) ?: "")
                row.put("artist", retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ARTIST) ?: "")
                row.put("album", retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ALBUM) ?: "")
                row.put("genre", retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_GENRE) ?: "")
                val duration = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L
                row.put("durationMs", duration)
            } catch (error: Throwable) {
                DebugLog.log(appContext, "skipped ${name}: ${error.javaClass.simpleName}")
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

    private class Placed(val file: DocumentFile, val folder: String)

    private fun collectAudio(doc: DocumentFile, folder: String, out: MutableList<Placed>) {
        if (doc.isDirectory) {
            val children = doc.listFiles() ?: return
            val here = doc.name?.takeIf { it.isNotBlank() } ?: folder
            for (child in children) {
                if (child.isDirectory) collectAudio(child, child.name?.takeIf { it.isNotBlank() } ?: here, out)
                else if (isAudio(child)) out.add(Placed(child, here))
            }
            return
        }
        if (isAudio(doc)) out.add(Placed(doc, folder))
    }

    private fun isAudio(doc: DocumentFile): Boolean {
        val mime = doc.type ?: ""
        if (mime.startsWith("audio/")) return true
        val name = doc.name?.lowercase() ?: return false
        return name.endsWith(".mp3") || name.endsWith(".wav") || name.endsWith(".m4a") ||
            name.endsWith(".aac") || name.endsWith(".flac") || name.endsWith(".ogg") ||
            name.endsWith(".opus") || name.endsWith(".aiff") || name.endsWith(".aif")
    }

}
