package expo.modules.airlanbridge

import java.io.File
import java.util.zip.ZipInputStream

private const val MAX_ARCHIVE = 5L * 1024 * 1024
private const val MAX_TOTAL = 15L * 1024 * 1024
private val formats = setOf("srt", "vtt", "ass", "ssa", "ttml")

internal fun extractSubtitle(zip: File, directory: File, season: Int, episode: Int): Map<String, String> {
  require(zip.isFile && zip.length() in 1..MAX_ARCHIVE) { "Invalid subtitle archive size" }
  val pattern = if (season > 0 && episode > 0) {
    Regex("""(?:s0?${season}[._\s-]*e|\b0?${season}x)0?${episode}(?!\d)""", RegexOption.IGNORE_CASE)
  } else null
  directory.mkdirs()
  val buffer = ByteArray(16 * 1024)
  var remaining = MAX_TOTAL
  var count = 0
  var chosen: File? = null
  var filename = ""
  var matched = false
  try {
    ZipInputStream(zip.inputStream().buffered()).use { input ->
      while (true) {
        val entry = input.nextEntry ?: break
        require(++count <= 100) { "Too many archive entries" }
        val name = entry.name.replace('\\', '/')
        val base = name.substringAfterLast('/')
        val ext = base.substringAfterLast('.', "").lowercase()
        val allowed = !entry.isDirectory && name.length <= 260 && !name.startsWith("/") &&
          ':' !in name && ".." !in name.split('/') && ext in formats
        val match = pattern?.containsMatchIn(base) == true
        val select = allowed && !matched && (chosen == null || match)
        if (select) {
          chosen?.delete()
          chosen = File.createTempFile("air_", ".$ext", directory)
          filename = base
          matched = match
        }
        // Count skipped entries too. nextEntry() would otherwise drain them outside the budget.
        (if (select) chosen?.outputStream() else null).use { output ->
          while (true) {
            val n = input.read(buffer, 0, minOf(buffer.size.toLong(), remaining + 1).toInt())
            if (n < 0) break
            remaining -= n
            require(remaining >= 0) { "Subtitle archive exceeds 15 MiB" }
            output?.write(buffer, 0, n)
          }
        }
      }
    }
    val result = requireNotNull(chosen) { "No supported subtitles" }
    return mapOf("filename" to filename, "filePath" to result.absolutePath)
  } catch (error: Throwable) {
    chosen?.delete()
    throw error
  }
}
