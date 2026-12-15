package ai.violetechoes.kittyplayer

/**
 * Who may connect to the playback session.
 * System controls stay allowed. Other apps are turned away.
 * Call [allowPackage] when a future Kitty add-on should connect.
 *
 * Media3 asks [PlaybackService.onGetSession] with a placeholder controller
 * (package [LEGACY_CONTROLLER_PACKAGE], unknown uid, not trusted) before it
 * knows the real caller. Rejecting that placeholder stops the service from
 * publishing the session, so the lock screen never gets a media notification.
 */
object SessionAccess {
    const val SYSTEM_UID = 1000
    const val LEGACY_CONTROLLER_PACKAGE = "android.media.session.MediaController"

    private val platformPackages = setOf(
        "com.android.systemui",
        "com.android.bluetooth",
        "com.google.android.projection.gearhead",
        "com.google.android.wearable.app",
        "com.google.android.apps.wearable",
        "com.motorola.systemui",
        "com.motorola.motodisplay",
    )

    private val addOnPackages = linkedSetOf<String>()

    fun allowPackage(packageName: String) {
        if (packageName.isNotBlank()) addOnPackages.add(packageName)
    }

    fun allow(
        packageName: String,
        ownPackage: String,
        uid: Int,
        trusted: Boolean,
        platformController: Boolean,
    ): Boolean {
        if (packageName.isNotEmpty() && packageName == ownPackage) return true
        if (platformController) return true
        if (trusted) return true
        if (uid == SYSTEM_UID) return true
        if (packageName in platformPackages || packageName in addOnPackages) return true
        if (packageName == LEGACY_CONTROLLER_PACKAGE && uid < 0) return true
        return false
    }
}
