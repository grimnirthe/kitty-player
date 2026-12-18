package ai.violetechoes.kittyplayer

/** Title shown on the lock screen. Tags win. The file name is the fallback. */
object NowPlayingText {
    fun title(title: String, fileName: String): String {
        val named = title.trim()
        if (named.isNotEmpty()) return named
        val leaf = fileName.trim().substringAfterLast('/').substringAfterLast(':').trim()
        val stem = if ('.' in leaf) leaf.substringBeforeLast('.') else leaf
        return stem.ifBlank { "PAW Player" }
    }

    /** Lock-screen text stays short so a bad tag cannot blow up the session. */
    fun clip(value: String, limit: Int = 180): String {
        val trimmed = value.trim()
        return if (trimmed.length <= limit) trimmed else trimmed.take(limit)
    }
}
