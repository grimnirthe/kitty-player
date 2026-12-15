package ai.violetechoes.kittyplayer

/** Title shown on the lock screen. Tags win. The file name is the fallback. */
object NowPlayingText {
    fun title(title: String, fileName: String): String {
        val named = title.trim()
        if (named.isNotEmpty()) return named
        val leaf = fileName.trim().substringAfterLast('/').substringAfterLast(':').trim()
        val stem = if ('.' in leaf) leaf.substringBeforeLast('.') else leaf
        return stem.ifBlank { "Kitty Player" }
    }
}
