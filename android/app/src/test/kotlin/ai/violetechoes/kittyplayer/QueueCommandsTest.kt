package ai.violetechoes.kittyplayer

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class QueueCommandsTest {
    @Test
    fun sameQueueDoesNotRestartAtZero() {
        assertFalse(QueueCommands.shouldReplaceMediaItems(true, 0, 0, 0, 30_000, false))
    }

    @Test
    fun differentQueueDoesRestart() {
        assertTrue(QueueCommands.shouldReplaceMediaItems(false, 0, 0, 0, 30_000, false))
    }

    @Test
    fun aDifferentSongStillStarts() {
        assertTrue(QueueCommands.shouldReplaceMediaItems(true, 2, 0, 0, 30_000, false))
    }

    @Test
    fun aRealSeekStillMoves() {
        assertTrue(QueueCommands.shouldReplaceMediaItems(true, 0, 0, 0, 30_000, true))
    }

    @Test
    fun logLineKeepsTheTimeAndReason() {
        assertEquals("1500 pause from lock screen", QueueCommands.formatLog(1500, "pause from lock screen"))
    }

}
