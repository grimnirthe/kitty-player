package ai.violetechoes.kittyplayer

import android.app.Application

class KittyApp : Application() {
    override fun onCreate() {
        super.onCreate()
        val previous = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { thread, error ->
            DebugLog.crash(this, thread, error)
            previous?.uncaughtException(thread, error)
        }
        DebugLog.log(this, "process start")
    }
}
