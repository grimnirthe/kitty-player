package ai.violetechoes.kittyplayer

/**
 * Who may connect to the playback session.
 * System controls stay allowed. Other apps are turned away.
 * Call [allowPackage] when a future Kitty add-on should connect.
 */
object SessionAccess {
    private val platformPackages = setOf(
        "com.android.systemui",
        "com.android.bluetooth",
        "com.google.android.projection.gearhead",
        "com.google.android.wearable.app",
        "com.google.android.apps.wearable",
    )

    private val addOnPackages = linkedSetOf<String>()

    fun allowPackage(packageName: String) {
        if (packageName.isNotBlank()) addOnPackages.add(packageName)
    }

    fun allow(
        packageName: String,
        ownPackage: String,
        trusted: Boolean,
        platformController: Boolean,
    ): Boolean {
        if (packageName.isNotEmpty() && packageName == ownPackage) return true
        if (platformController) return true
        if (packageName in platformPackages || packageName in addOnPackages) return true
        return trusted
    }
}
