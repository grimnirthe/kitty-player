package ai.violetechoes.kittyplayer

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SessionAccessTest {
    private val own = "ai.violetechoes.kittyplayer"

    @Test
    fun theAppItselfCanConnect() {
        assertTrue(SessionAccess.allow(own, own, trusted = false, platformController = false))
    }

    @Test
    fun systemUiBluetoothAutoAndWearCanConnect() {
        assertTrue(SessionAccess.allow("com.android.systemui", own, false, false))
        assertTrue(SessionAccess.allow("com.android.bluetooth", own, false, false))
        assertTrue(SessionAccess.allow("com.google.android.projection.gearhead", own, false, false))
        assertTrue(SessionAccess.allow("com.google.android.wearable.app", own, false, false))
    }

    @Test
    fun aTrustedPlatformControllerCanConnect() {
        assertTrue(SessionAccess.allow("com.example.oem.media", own, trusted = true, platformController = true))
    }

    @Test
    fun anotherAppCannotConnect() {
        assertFalse(SessionAccess.allow("com.example.snooper", own, trusted = false, platformController = false))
    }

    @Test
    fun aFutureAddOnCanBeAllowed() {
        SessionAccess.allowPackage("ai.violetechoes.addon")
        assertTrue(SessionAccess.allow("ai.violetechoes.addon", own, false, false))
    }
}
