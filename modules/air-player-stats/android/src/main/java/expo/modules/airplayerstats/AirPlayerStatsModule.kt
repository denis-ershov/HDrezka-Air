package expo.modules.airplayerstats

import android.app.ActivityManager
import android.content.ComponentCallbacks2
import android.content.Context
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.os.Build
import androidx.media3.common.util.UnstableApi
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.FileInputStream
import java.security.MessageDigest

@UnstableApi
class AirPlayerStatsModule : Module() {
  private var plugin: AirPlayerStatsPlugin? = null
  private var memoryCallbacks: ComponentCallbacks2? = null

  override fun definition() = ModuleDefinition {
    Name("AirPlayerStats")

    Events("onMemoryPressure")

    OnCreate {
      plugin = AirPlayerStatsPlugin()

      val app = appContext.reactContext?.applicationContext
      if (app != null) {
        val cb = object : ComponentCallbacks2 {
          override fun onConfigurationChanged(newConfig: Configuration) {}

          @Deprecated("Deprecated in Java")
          override fun onLowMemory() {
            sendEvent(
              "onMemoryPressure",
              mapOf("level" to ComponentCallbacks2.TRIM_MEMORY_RUNNING_CRITICAL, "severe" to true)
            )
          }

          override fun onTrimMemory(level: Int) {
            // Исключаем TRIM_MEMORY_UI_HIDDEN (20 — обычное сворачивание UI, не дефицит памяти).
            val isRealPressure = level == ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW ||
              level == ComponentCallbacks2.TRIM_MEMORY_RUNNING_CRITICAL ||
              level >= ComponentCallbacks2.TRIM_MEMORY_MODERATE
            if (isRealPressure) {
              val isSevere = level == ComponentCallbacks2.TRIM_MEMORY_RUNNING_CRITICAL ||
                level >= ComponentCallbacks2.TRIM_MEMORY_COMPLETE
              sendEvent("onMemoryPressure", mapOf("level" to level, "severe" to isSevere))
            }
          }
        }
        app.registerComponentCallbacks(cb)
        memoryCallbacks = cb
      }
    }

    OnDestroy {
      val app = appContext.reactContext?.applicationContext
      memoryCallbacks?.let { cb ->
        try {
          app?.unregisterComponentCallbacks(cb)
        } catch (_: Throwable) {
          // Игнорируем, если контекст уже уничтожен.
        }
      }
      memoryCallbacks = null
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

    // Работает на всех версиях Android, включая API 34–37+, где onTrimMemory ограничен.
    Function("getMemoryState") {
      val app = appContext.reactContext?.applicationContext
      val am = app?.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
      val mi = ActivityManager.MemoryInfo()
      if (am != null) {
        am.getMemoryInfo(mi)
      }
      val rt = Runtime.getRuntime()
      val maxHeap = rt.maxMemory().coerceAtLeast(1L)
      val usedHeap = (rt.totalMemory() - rt.freeMemory()).coerceAtLeast(0L)
      val mb = 1024L * 1024L
      mapOf(
        "lowMemory" to mi.lowMemory,
        "availMemMb" to (mi.availMem / mb),
        "thresholdMb" to (mi.threshold / mb),
        "totalMemMb" to (mi.totalMem / mb),
        "heapUsedRatio" to (usedHeap.toDouble() / maxHeap.toDouble())
      )
    }

    AsyncFunction("computeFileSha256") { rawPath: String ->
      val cleanPath = rawPath.removePrefix("file://")
      val file = File(cleanPath)
      if (!file.isFile) {
        throw IllegalArgumentException("File not found for SHA-256")
      }
      val digest = MessageDigest.getInstance("SHA-256")
      val buffer = ByteArray(64 * 1024)
      FileInputStream(file).use { input ->
        while (true) {
          val read = input.read(buffer)
          if (read <= 0) break
          digest.update(buffer, 0, read)
        }
      }
      digest.digest().joinToString("") { "%02x".format(it) }
    }

    // Проверка пакета, возрастания versionCode и SHA-256 сертификата APK до установки (A4).
    AsyncFunction("verifyUpdateApk") { rawPath: String, expectedPackage: String, currentVersionCode: Double, expectedCertSha256: String ->
      val app = appContext.reactContext?.applicationContext
        ?: throw IllegalStateException("Android context unavailable")
      val cleanPath = rawPath.removePrefix("file://")
      val file = File(cleanPath)
      if (!file.isFile) {
        throw IllegalArgumentException("APK file not found")
      }

      val pm = app.packageManager
      val pkgInfo = (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        pm.getPackageArchiveInfo(
          cleanPath,
          PackageManager.PackageInfoFlags.of(PackageManager.GET_SIGNING_CERTIFICATES.toLong())
        )
      } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
        @Suppress("DEPRECATION")
        pm.getPackageArchiveInfo(cleanPath, PackageManager.GET_SIGNING_CERTIFICATES)
      } else {
        @Suppress("DEPRECATION")
        pm.getPackageArchiveInfo(cleanPath, PackageManager.GET_SIGNATURES)
      }) ?: throw IllegalArgumentException("Invalid APK archive")

      if (pkgInfo.packageName != expectedPackage) {
        throw SecurityException("APK package mismatch: ${pkgInfo.packageName}")
      }

      val archiveVersionCode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
        pkgInfo.longVersionCode
      } else {
        @Suppress("DEPRECATION")
        pkgInfo.versionCode.toLong()
      }
      if (archiveVersionCode <= currentVersionCode.toLong()) {
        throw SecurityException("APK version downgrade rejected ($archiveVersionCode <= ${currentVersionCode.toLong()})")
      }

      val signatures = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
        val si = pkgInfo.signingInfo
        if (si == null) emptyArray()
        else if (si.hasMultipleSigners()) si.apkContentsSigners else si.signingCertificateHistory
      } else {
        @Suppress("DEPRECATION")
        pkgInfo.signatures ?: emptyArray()
      }

      val normalizedExpected = expectedCertSha256.replace(":", "").trim().lowercase()
      val sha = MessageDigest.getInstance("SHA-256")
      val certMatches = signatures.any { sig ->
        val actual = sha.digest(sig.toByteArray()).joinToString("") { "%02x".format(it) }
        actual == normalizedExpected
      }
      if (!certMatches) {
        throw SecurityException("APK signing certificate mismatch")
      }

      mapOf(
        "packageName" to pkgInfo.packageName,
        "versionCode" to archiveVersionCode.toDouble(),
        "verified" to true
      )
    }
  }
}
