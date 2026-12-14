package ai.violetechoes.kittyplayer

import android.content.Context
import android.util.Log
import java.io.File
import java.io.PrintWriter
import java.io.StringWriter

object DebugLog {
    private const val NAME = "kitty-debug.log"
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
            file(context).appendText(line + "\n")
        } catch (error: Exception) {
            Log.e("KittyPlayer", "could not write debug log", error)
        }
    }

    fun crash(context: Context?, thread: Thread, error: Throwable) {
        val writer = StringWriter()
        error.printStackTrace(PrintWriter(writer))
        log(context, "CRASH thread=${thread.name} ${error.javaClass.name}: ${error.message}\n$writer")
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
