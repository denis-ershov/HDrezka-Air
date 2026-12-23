package expo.modules.airplayerstats

import androidx.media3.common.util.UnstableApi
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

@UnstableApi
class AirPlayerStatsModule : Module() {
  private var plugin: AirPlayerStatsPlugin? = null

  override fun definition() = ModuleDefinition {
    Name("AirPlayerStats")

    OnCreate {
      plugin = AirPlayerStatsPlugin()
    }

    OnDestroy {
      plugin?.release()
      plugin = null
    }

    Function("getStats") {
      val s = plugin?.getSnapshot() ?: PlayerStatsSnapshot()
      mapOf(
        "videoCodec" to s.videoCodec,
        "audioCodec" to s.audioCodec,
        "width" to s.width,
        "height" to s.height,
        "frameRate" to s.frameRate,
        "videoBitrateBps" to s.videoBitrateBps,
        "droppedFrames" to s.droppedFrames,
        "bufferedAheadMs" to s.bufferedAheadMs,
        "usedMemoryMb" to s.usedMemoryMb,
        "maxMemoryMb" to s.maxMemoryMb
      )
    }
  }
}
