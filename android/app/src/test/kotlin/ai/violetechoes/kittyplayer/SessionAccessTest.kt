package ai.violetechoes.kittyplayer

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SessionAccessTest {
    private val own = "ai.violetechoes.kittyplayer"

    @Test
    fun theAppItselfCanConnect() {
        assertTrue(SessionAccess.allow(own, own, uid = 10421, trusted = false, platformController = false))
    }

    @Test
    fun systemUiBluetoothAutoAndWearCanConnect() {
        assertTrue(SessionAccess.allow("com.android.systemui", own, uid = 10001, trusted = false, platformController = false))
        assertTrue(SessionAccess.allow("com.android.bluetooth", own, uid = 1002, trusted = false, platformController = false))
        assertTrue(SessionAccess.allow("com.google.android.projection.gearhead", own, uid = 10150, trusted = false, platformController = false))
        assertTrue(SessionAccess.allow("com.google.android.wearable.app", own, uid = 10151, trusted = false, platformController = false))
    }

    @Test
    fun motorolaLockScreenPackagesCanConnect() {
        assertTrue(SessionAccess.allow("com.motorola.systemui", own, uid = 10047, trusted = false, platformController = false))
        assertTrue(SessionAccess.allow("com.motorola.motodisplay", own, uid = 10048, trusted = false, platformController = false))
    }

    @Test
    fun aTrustedControllerCanConnect() {
        assertTrue(SessionAccess.allow("com.example.oem.media", own, uid = 10200, trusted = true, platformController = false))
    }

    @Test
    fun theSystemUidCanConnect() {
        assertTrue(SessionAccess.allow("com.motorola.lockscreen", own, uid = SessionAccess.SYSTEM_UID, trusted = false, platformController = false))
    }

    @Test
    fun theLegacyPlaceholderCanConnect() {
        assertTrue(
            SessionAccess.allow(
                SessionAccess.LEGACY_CONTROLLER_PACKAGE,
                own,
                uid = -1,
                trusted = false,
                platformController = false,
            ),
        )
    }

    @Test
    fun aNamedAppUsingTheLegacyPackageCannotConnect() {
        assertFalse(
            SessionAccess.allow(
                SessionAccess.LEGACY_CONTROLLER_PACKAGE,
                own,
                uid = 10456,
                trusted = false,
                platformController = false,
            ),
        )
    }

    @Test
    fun anotherAppCannotConnect() {
        assertFalse(SessionAccess.allow("com.example.snooper", own, uid = 10333, trusted = false, platformController = false))
        assertFalse(SessionAccess.allow("com.motorola.gallery", own, uid = 10334, trusted = false, platformController = false))
    }

    @Test
    fun aFutureAddOnCanBeAllowed() {
        SessionAccess.allowPackage("ai.violetechoes.addon")
        assertTrue(SessionAccess.allow("ai.violetechoes.addon", own, uid = 10999, trusted = false, platformController = false))
    }

    @Test
    fun titleFallsBackToTheFileName() {
        assertEquals("Night Drive", NowPlayingText.title("Night Drive", "ignored.mp3"))
        assertEquals("night-drive", NowPlayingText.title("  ", "Music/night-drive.mp3"))
        assertEquals("song", NowPlayingText.title("", "primary:Music/song.flac"))
        assertEquals("PAW Player", NowPlayingText.title("", ""))
    }

    @Test
    fun aLongTagIsShortened() {
        val huge = "x".repeat(400)
        assertEquals(180, NowPlayingText.clip(huge).length)
        assertEquals("Night", NowPlayingText.clip("  Night  "))
    }
}
