package ai.violetechoes.kittyplayer

import android.content.Context
import android.util.Log
import java.io.File
import java.io.PrintWriter
import java.io.StringWriter

object DebugLog {
    private const val NAME = "kitty-debug.log"
    private const val MAX_BYTES = 256 * 1024
    private const val KEEP_BYTES = 192 * 1024
    private val memory = ArrayDeque<String>()

    fun file(context: Context): File = File(context.filesDir, NAME)

    fun log(context: Context?, message: String) {
        val line = QueueCommands.formatLog(System.currentTimeMillis(), message)
        Log.i("KittyPlayer", line)
        synchronized(memory) {
            memory.addLast(line)
            while (memory.size > 200) memory.removeFirst()
        }
        if (context == null) return
        try {
            appendNewest(file(context), line)
        } catch (error: Exception) {
            Log.e("KittyPlayer", "could not write debug log", error)
        }
    }

    private fun appendNewest(saved: File, line: String) {
        saved.appendText(line + "\n")
        if (saved.length() <= MAX_BYTES) return
        val bytes = saved.readBytes()
        var start = (bytes.size - KEEP_BYTES).coerceAtLeast(0)
        while (start < bytes.size && bytes[start] != '\n'.code.toByte()) start += 1
        if (start < bytes.size) start += 1
        saved.writeBytes(bytes.copyOfRange(start.coerceAtMost(bytes.size), bytes.size))
    }

    fun crash(context: Context?, thread: Thread, error: Throwable) {
        val writer = StringWriter()
        error.printStackTrace(PrintWriter(writer))
        log(context, "CRASH thread=${thread.name} ${error.javaClass.name}: ${error.message}\n$writer")
    }

    fun lastCrash(context: Context): String {
        val text = text(context)
        val marker = "CRASH thread="
        val start = text.lastIndexOf(marker)
        if (start < 0) return ""
        return text.substring(start).lineSequence().firstOrNull()?.take(240).orEmpty()
    }

    fun text(context: Context): String {
        val onDisk = try {
            val saved = file(context)
            if (saved.isFile) saved.readText() else ""
        } catch (_: Exception) {
            ""
        }
        val recent = synchronized(memory) { memory.joinToString("\n") }
        return listOf(onDisk.trim(), recent.trim()).filter { it.isNotEmpty() }.joinToString("\n")
    }
}
