package expo.modules.airlanbridge

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.util.zip.ZipInputStream

class AirLanBridgeModule : Module() {
  private var server: AirLanHttpServer? = null

  override fun definition() = ModuleDefinition {
    Name("AirLanBridge")

    Events("onLoginReceived", "onSubtitleReceived", "onHandoffReceived")

    Function("start") { mode: String ->
      val ctx = appContext.reactContext ?: throw IllegalStateException("ReactContext unavailable")
      val instance = server ?: AirLanHttpServer(
        context = ctx,
        onLoginReceived = { username, password, mirror ->
          sendEvent("onLoginReceived", mapOf("username" to username, "password" to password, "mirror" to mirror))
        },
        onSubtitleReceived = { filePath, filename ->
          sendEvent("onSubtitleReceived", mapOf("filePath" to filePath, "filename" to filename))
        },
        onHandoffReceived = { url, positionSec ->
          sendEvent("onHandoffReceived", mapOf("url" to url, "positionSec" to positionSec))
        }
      ).also { server = it }

      val session = instance.start(mode)
      mapOf(
        "host" to session.host,
        "port" to session.port,
        "pin" to session.pin,
        "qrUrl" to session.qrUrl,
        "shortUrl" to session.shortUrl
      )
    }

    Function("stop") {
      server?.stop()
    }

    Function("getStorageEncryptionKey") {
      val ctx = appContext.reactContext ?: return@Function null
      AirLanKeystore.getOrCreateStorageKey(ctx)
    }

    Function("extractZipSubtitle") { zipPath: String, season: Int, episode: Int ->
      val ctx = appContext.reactContext ?: return@Function null
      val cleanPath = zipPath.removePrefix("file://")
      val zipFile = File(cleanPath)
      if (!zipFile.exists() || zipFile.length() > 5L * 1024 * 1024) return@Function null

      val allowedExts = setOf(".srt", ".vtt", ".ass", ".ssa", ".ttml")
      val outDir = File(ctx.cacheDir, "air-subtitles").apply { mkdirs() }
      val extracted = mutableListOf<Pair<String, File>>()
      var totalBytes = 0L
      var count = 0

      ZipInputStream(zipFile.inputStream().buffered()).use { zis ->
        while (true) {
          val entry = zis.nextEntry ?: break
          count += 1
          if (count > 100) break
          if (entry.isDirectory) continue
          val name = entry.name.replace('\\', '/')
          if (name.startsWith("/") || name.contains("../") || name.lowercase().endsWith(".zip")) continue
          val baseName = File(name).name
          val ext = "." + baseName.substringAfterLast('.', "").lowercase()
          if (!allowedExts.contains(ext)) continue

          val bytes = zis.readBytes()
          totalBytes += bytes.size
          if (totalBytes > 15L * 1024 * 1024) break

          val safeName = baseName.replace(Regex("[^a-zA-Z0-9._\\-а-яА-ЯёЁ ]"), "_")
          val outFile = File(outDir, "${System.currentTimeMillis()}_$safeName")
          outFile.writeBytes(bytes)
          extracted.add(baseName to outFile)
        }
      }

      if (extracted.isEmpty()) return@Function null
      val sPad = season.toString().padStart(2, '0')
      val ePad = episode.toString().padStart(2, '0')
      val patterns = if (season > 0 && episode > 0) listOf(
        Regex("s0?$season[._\\s-]*e0?$episode(?!\\d)", RegexOption.IGNORE_CASE),
        Regex("\\b0?${season}x0?$episode(?!\\d)", RegexOption.IGNORE_CASE),
        Regex("s${sPad}e$ePad", RegexOption.IGNORE_CASE)
      ) else emptyList()

      val chosen = patterns.firstNotNullOfOrNull { re ->
        extracted.firstOrNull { (name, _) -> re.containsMatchIn(name) }
      } ?: extracted.first()

      mapOf("filename" to chosen.first, "filePath" to chosen.second.absolutePath)
    }

    OnDestroy {
      server?.shutdown()
      server = null
    }
  }
}
