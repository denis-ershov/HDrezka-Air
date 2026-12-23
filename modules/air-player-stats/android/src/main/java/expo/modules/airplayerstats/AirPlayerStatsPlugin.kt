package expo.modules.airplayerstats

import android.os.Handler
import android.os.Looper
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.analytics.AnalyticsListener
import com.twg.video.core.plugins.ReactNativeVideoPlugin
import com.twg.video.view.VideoView
import java.lang.ref.WeakReference

data class PlayerStatsSnapshot(
  val videoCodec: String = "",
  val audioCodec: String = "",
  val width: Int = 0,
  val height: Int = 0,
  val frameRate: Float = 0f,
  val videoBitrateBps: Int = 0,
  val droppedFrames: Long = 0L,
  val bufferedAheadMs: Long = 0L,
  val usedMemoryMb: Long = 0L,
  val maxMemoryMb: Long = 0L
)

/**
 * Нативный плагин статистики потока для Media3 через `ReactNativeVideoPlugin` (Этап 3).
 * Регистрируется в конструкторе базового класса (как `SubtitleStylePlugin` в Lumen).
 */
@UnstableApi
class AirPlayerStatsPlugin : ReactNativeVideoPlugin(NAME) {
  companion object {
    const val NAME = "AirPlayerStats"
  }

  private val handler = Handler(Looper.getMainLooper())
  private var activeView: WeakReference<VideoView>? = null
  private var attachedPlayer: WeakReference<ExoPlayer>? = null

  @Volatile
  private var droppedFrames: Long = 0L

  private val analyticsListener = object : AnalyticsListener {
    override fun onDroppedVideoFrames(
      eventTime: AnalyticsListener.EventTime,
      droppedCount: Int,
      elapsedMs: Long
    ) {
      droppedFrames += droppedCount.toLong()
    }
  }

  override fun onVideoViewCreated(view: WeakReference<VideoView>) {
    handler.post {
      activeView = view
      attachToPlayer(view.get())
    }
  }

  override fun onVideoViewDestroyed(view: WeakReference<VideoView>) {
    val destroyed = view.get()
    handler.post {
      if (activeView?.get() === destroyed) {
        detachPlayer()
        activeView = null
      }
    }
  }

  fun release() {
    handler.post {
      detachPlayer()
      activeView = null
    }
  }

  private fun attachToPlayer(view: VideoView?) {
    val exo = view?.playerView?.player as? ExoPlayer ?: return
    if (attachedPlayer?.get() === exo) {
      return
    }
    detachPlayer()
    droppedFrames = 0L
    exo.addAnalyticsListener(analyticsListener)
    attachedPlayer = WeakReference(exo)
  }

  private fun detachPlayer() {
    attachedPlayer?.get()?.removeAnalyticsListener(analyticsListener)
    attachedPlayer = null
  }

  fun getSnapshot(): PlayerStatsSnapshot {
    val exo = attachedPlayer?.get() ?: (activeView?.get()?.playerView?.player as? ExoPlayer)
    val videoFormat = exo?.videoFormat
    val audioFormat = exo?.audioFormat
    val bufferedAhead = if (exo != null) {
      (exo.bufferedPosition - exo.currentPosition).coerceAtLeast(0L)
    } else {
      0L
    }
    val rt = Runtime.getRuntime()
    val usedMb = (rt.totalMemory() - rt.freeMemory()) / (1024L * 1024L)
    val maxMb = rt.maxMemory() / (1024L * 1024L)

    return PlayerStatsSnapshot(
      videoCodec = videoFormat?.sampleMimeType ?: videoFormat?.codecs ?: "",
      audioCodec = audioFormat?.sampleMimeType ?: audioFormat?.codecs ?: "",
      width = (videoFormat?.width ?: 0).coerceAtLeast(0),
      height = (videoFormat?.height ?: 0).coerceAtLeast(0),
      frameRate = if ((videoFormat?.frameRate ?: 0f) > 0f) videoFormat!!.frameRate else 0f,
      videoBitrateBps = (videoFormat?.bitrate ?: 0).coerceAtLeast(0),
      droppedFrames = droppedFrames,
      bufferedAheadMs = bufferedAhead,
      usedMemoryMb = usedMb,
      maxMemoryMb = maxMb
    )
  }
}
