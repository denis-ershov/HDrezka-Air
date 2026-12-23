package expo.modules.airlanbridge

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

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

    OnDestroy {
      server?.shutdown()
      server = null
    }
  }
}
