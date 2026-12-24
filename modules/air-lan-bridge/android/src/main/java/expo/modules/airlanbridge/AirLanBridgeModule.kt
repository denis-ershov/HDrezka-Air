package expo.modules.airlanbridge

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.security.SecureRandom

class AirLanBridgeModule : Module() {
  private var server: AirLanHttpServer? = null

  override fun definition() = ModuleDefinition {
    Name("AirLanBridge")

    Events("onLoginReceived", "onSubtitleReceived", "onHandoffReceived")

    Function("start") { mode: String, labels: Map<String, String> ->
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

      val session = instance.start(mode, labels)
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

    Function("createPinSalt") {
      ByteArray(16).also { SecureRandom().nextBytes(it) }.joinToString("") { "%02x".format(it) }
    }

    AsyncFunction("extractZipSubtitle") { zipPath: String, season: Int, episode: Int ->
      val ctx = appContext.reactContext ?: error("ReactContext unavailable")
      val zipFile = File(zipPath.removePrefix("file://"))
      extractSubtitle(zipFile, File(ctx.cacheDir, "air-subtitles"), season, episode)
    }

    OnDestroy {
      server?.shutdown()
      server = null
    }
  }
}
