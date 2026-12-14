package ai.violetechoes.kittyplayer

/**
 * Decides whether a new queue command would rebuild the player and jump to 0.
 * Rebuilding the same songs is what made the scrubber snap back to the start.
 */
object QueueCommands {
    fun shouldReplaceMediaItems(
        sameItems: Boolean,
        requestedIndex: Int,
        currentIndex: Int,
        requestedPositionMs: Long,
        currentPositionMs: Long,
        userSeek: Boolean,
    ): Boolean {
        if (!sameItems) return true
        if (requestedIndex != currentIndex) return true
        if (userSeek) return kotlin.math.abs(requestedPositionMs - currentPositionMs) > 1500
        return false
    }

    fun formatLog(epochMs: Long, message: String): String = "$epochMs $message"
}
