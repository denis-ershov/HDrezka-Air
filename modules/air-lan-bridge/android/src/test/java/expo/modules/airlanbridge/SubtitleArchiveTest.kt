package expo.modules.airlanbridge

import java.io.File
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class SubtitleArchiveTest {
  @get:Rule val folder = TemporaryFolder()

  private fun unpack(vararg entries: Pair<String, Int>): Map<String, String> {
    val file = folder.newFile()
    ZipOutputStream(file.outputStream()).use { zip ->
      for ((name, size) in entries) {
        zip.putNextEntry(ZipEntry(name))
        repeat(size) { zip.write(ByteArray(1024)) }
        zip.closeEntry()
      }
    }
    return extractSubtitle(file, File(folder.root, "out"), 1, 2)
  }

  @Test fun picksEpisodeAndRemovesOtherFiles() {
    val result = unpack("../S01E02.srt" to 1, "S01E020.srt" to 2, "season/S01E02.srt" to 3)
    assertEquals("S01E02.srt", result["filename"])
    assertEquals(3072L, File(result.getValue("filePath")).length())
    assertEquals(1, File(folder.root, "out").listFiles()!!.size)
  }

  @Test fun limitCountsSkippedFilesAndRemovesPartialOutput() {
    assertThrows(IllegalArgumentException::class.java) {
      unpack("S01E02.srt" to 1024, "skip.txt" to 14337)
    }
    assertEquals(0, File(folder.root, "out").listFiles()!!.size)
  }

  @Test fun excessiveEntryCountRejectsWholeArchive() {
    assertThrows(IllegalArgumentException::class.java) {
      unpack(*(1..101).map { "$it.srt" to 1 }.toTypedArray())
    }
    assertEquals(0, File(folder.root, "out").listFiles()!!.size)
  }
}
