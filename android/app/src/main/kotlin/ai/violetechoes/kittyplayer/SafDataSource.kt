package ai.violetechoes.kittyplayer

import android.content.ContentResolver
import android.net.Uri
import android.os.ParcelFileDescriptor
import androidx.media3.common.C
import androidx.media3.datasource.BaseDataSource
import androidx.media3.datasource.DataSpec
import java.io.FileInputStream
import java.nio.ByteBuffer
import java.nio.channels.FileChannel

/**
 * Reads a Storage Access Framework document with a real file position.
 * ExoPlayer's built-in content reader uses skip(), which stops after the
 * first buffered stretch of a large WAV on some phones.
 */
class SafDataSource(private val resolver: ContentResolver) : BaseDataSource(false) {
    private var descriptor: ParcelFileDescriptor? = null
    private var channel: FileChannel? = null
    private var uri: Uri? = null
    private var bytesRemaining: Long = 0
    private var opened: Boolean = false

    override fun open(dataSpec: DataSpec): Long {
        transferInitializing(dataSpec)
        val openedDescriptor = resolver.openFileDescriptor(dataSpec.uri, "r")
            ?: throw java.io.IOException("Cannot open ${dataSpec.uri}")
        descriptor = openedDescriptor
        val input = FileInputStream(openedDescriptor.fileDescriptor)
        val openedChannel = input.channel
        channel = openedChannel
        uri = dataSpec.uri
        if (dataSpec.position > 0) openedChannel.position(dataSpec.position)
        val fileLength = openedDescriptor.statSize
        bytesRemaining = when {
            dataSpec.length != C.LENGTH_UNSET.toLong() -> dataSpec.length
            fileLength >= 0 -> (fileLength - dataSpec.position).coerceAtLeast(0)
            else -> C.LENGTH_UNSET.toLong()
        }
        opened = true
        transferStarted(dataSpec)
        return bytesRemaining
    }

    override fun read(buffer: ByteArray, offset: Int, length: Int): Int {
        if (length == 0) return 0
        if (bytesRemaining == 0L) return C.RESULT_END_OF_INPUT
        val toRead = if (bytesRemaining == C.LENGTH_UNSET.toLong()) length
        else minOf(length.toLong(), bytesRemaining).toInt()
        val read = channel?.read(ByteBuffer.wrap(buffer, offset, toRead)) ?: C.RESULT_END_OF_INPUT
        if (read < 0) return C.RESULT_END_OF_INPUT
        if (bytesRemaining != C.LENGTH_UNSET.toLong()) bytesRemaining -= read
        bytesTransferred(read)
        return read
    }

    override fun getUri(): Uri? = uri

    override fun close() {
        uri = null
        try {
            channel?.close()
        } catch (_: Exception) {
            // The descriptor close below releases the file.
        }
        channel = null
        try {
            descriptor?.close()
        } catch (_: Exception) {
            // Already closed.
        }
        descriptor = null
        if (opened) {
            opened = false
            transferEnded()
        }
    }
}
