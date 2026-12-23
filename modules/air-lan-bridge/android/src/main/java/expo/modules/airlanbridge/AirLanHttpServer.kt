package expo.modules.airlanbridge

import android.content.Context
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.net.Inet4Address
import java.net.NetworkInterface
import java.net.ServerSocket
import java.net.Socket
import java.net.URLDecoder
import java.security.SecureRandom
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit

data class LanBridgeSession(
  val host: String,
  val port: Int,
  val token: String,
  val pin: String,
  val qrUrl: String,
  val shortUrl: String
)

/**
 * Лёгкий локальный HTTP-сервер HDrezka Air (без внешних зависимостей, чистый ServerSocket).
 *
 * Поддерживает:
 * - QR-код для телефона: `http://<tv-ip>:<port>/?token=<one-time-token>` (вход в 1 шаг).
 * - Короткий URL для ПК: `http://<tv-ip>:<port>` + одноразовый 6-значный PIN с экрана ТВ.
 * - Маршруты: `/api/login` (логин/пароль/зеркало), `/api/subtitles` (загрузка файла),
 *   `/api/handoff` (передача ссылки и точной секунды просмотра между браузером и ТВ).
 *
 * Безопасность:
 * - Запускается только по запросу пользователя и автоостанавливается через 5 минут.
 * - Лимит тела запроса 10 МБ, проверка расширений файлов, пароли не логируются.
 */
class AirLanHttpServer(
  private val context: Context,
  private val onLoginReceived: (username: String, password: String, mirror: String) -> Unit,
  private val onSubtitleReceived: (filePath: String, filename: String) -> Unit,
  private val onHandoffReceived: (url: String, positionSec: Double) -> Unit
) {
  companion object {
    private const val MAX_JSON_BYTES = 64 * 1024 // 64 KB для JSON-запросов (login/handoff)
    private const val MAX_SUBTITLE_BYTES = 5 * 1024 * 1024 // 5 MB для субтитров/ZIP
    private const val MAX_AUTH_FAILURES = 5
    private const val AUTO_STOP_MINUTES = 5L
    private val ALLOWED_EXTS = setOf(".srt", ".vtt", ".ass", ".ssa", ".ttml", ".zip")
  }

  private val random = SecureRandom()
  private val executor = Executors.newFixedThreadPool(4)
  private val scheduler = Executors.newSingleThreadScheduledExecutor()

  @Volatile
  private var serverSocket: ServerSocket? = null
  @Volatile
  private var activeMode: String = ""
  @Volatile
  private var activeToken: String = ""
  @Volatile
  private var activePin: String = ""
  @Volatile
  private var failedAuthAttempts: Int = 0
  private var autoStopFuture: ScheduledFuture<*>? = null

  @Synchronized
  fun start(mode: String = "login"): LanBridgeSession {
    stop()

    val socket = ServerSocket(0)
    val port = socket.localPort
    val ip = detectLocalIpv4() ?: "127.0.0.1"
    val tokenBytes = ByteArray(16).also { random.nextBytes(it) }
    val token = tokenBytes.joinToString("") { "%02x".format(it) }
    val pin = "%06d".format(random.nextInt(1_000_000))

    serverSocket = socket
    activeMode = mode
    activeToken = token
    activePin = pin
    failedAuthAttempts = 0

    autoStopFuture = scheduler.schedule({ stop() }, AUTO_STOP_MINUTES, TimeUnit.MINUTES)

    executor.execute {
      while (!socket.isClosed) {
        try {
          val client = socket.accept()
          executor.execute { handleClient(client, mode) }
        } catch (_: Exception) {
          break
        }
      }
    }

    val shortUrl = "http://$ip:$port"
    val qrUrl = "$shortUrl/?mode=$mode&token=$token"

    return LanBridgeSession(
      host = ip,
      port = port,
      token = token,
      pin = pin,
      qrUrl = qrUrl,
      shortUrl = shortUrl
    )
  }

  @Synchronized
  fun stop() {
    autoStopFuture?.cancel(false)
    autoStopFuture = null
    activeMode = ""
    activeToken = ""
    activePin = ""
    failedAuthAttempts = 0
    try {
      serverSocket?.close()
    } catch (_: Exception) {
    }
    serverSocket = null
  }

  fun shutdown() {
    stop()
    cleanupTempSubtitles(maxTotalBytes = 0)
    executor.shutdownNow()
    scheduler.shutdownNow()
  }

  private fun cleanupTempSubtitles(maxTotalBytes: Long = 15L * 1024 * 1024) {
    try {
      val dir = File(context.cacheDir, "air-subtitles")
      if (!dir.exists()) return
      val files = dir.listFiles()?.sortedBy { it.lastModified() } ?: return
      var total = files.sumOf { it.length() }
      for (f in files) {
        if (total <= maxTotalBytes && maxTotalBytes > 0) break
        total -= f.length()
        f.delete()
      }
    } catch (_: Exception) {
    }
  }

  private fun handleClient(socket: Socket, defaultMode: String) {
    socket.use { s ->
      s.soTimeout = 15_000
      val input = BufferedInputStream(s.getInputStream())
      val requestLine = readLine(input) ?: return
      val parts = requestLine.split(" ")
      if (parts.size < 2) return

      val method = parts[0].uppercase()
      val fullPath = parts[1]
      val path = fullPath.substringBefore("?")
      val query = parseQuery(fullPath.substringAfter("?", ""))

      val headers = mutableMapOf<String, String>()
      while (true) {
        val line = readLine(input) ?: break
        if (line.isEmpty()) break
        val idx = line.indexOf(':')
        if (idx > 0) {
          headers[line.substring(0, idx).trim().lowercase()] = line.substring(idx + 1).trim()
        }
      }

      if (method == "GET" && (path == "/" || path == "/login" || path == "/subtitles" || path == "/handoff")) {
        val tokenInQuery = query["token"] ?: ""
        val mode = query["mode"] ?: defaultMode
        sendResponse(s, 200, "text/html; charset=utf-8", buildHtmlPage(mode, tokenInQuery))
        return
      }

      if (method == "POST") {
        val requiredMode = when (path) {
          "/api/login" -> "login"
          "/api/subtitles" -> "subtitles"
          "/api/handoff" -> "handoff"
          else -> null
        }

        // Строгая изоляция режимов: сервер принимает только тот endpoint, который открыт на ТВ.
        if (requiredMode == null || requiredMode != activeMode) {
          sendResponse(s, 403, "application/json", """{"ok":false,"error":"Endpoint disabled for active session mode"}""")
          return
        }

        val maxLimit = if (path == "/api/subtitles") MAX_SUBTITLE_BYTES else MAX_JSON_BYTES
        val contentLength = headers["content-length"]?.toIntOrNull() ?: 0
        if (contentLength <= 0 || contentLength > maxLimit) {
          sendResponse(s, 413, "application/json", """{"ok":false,"error":"Payload too large or empty"}""")
          return
        }

        val body = readExactBytes(input, contentLength)
        val authHeaderToken = headers["x-air-token"] ?: query["token"] ?: ""
        val authHeaderPin = headers["x-air-pin"] ?: query["pin"] ?: ""

        if (!isAuthorized(authHeaderToken, authHeaderPin)) {
          failedAuthAttempts += 1
          if (failedAuthAttempts >= MAX_AUTH_FAILURES) {
            scheduler.schedule({ stop() }, 100, TimeUnit.MILLISECONDS)
          }
          sendResponse(s, 403, "application/json", """{"ok":false,"error":"Invalid token or PIN"}""")
          return
        }

        when (path) {
          "/api/login" -> {
            val json = JSONObject(String(body, Charsets.UTF_8))
            val username = json.optString("username", "").trim()
            val mirror = json.optString("mirror", "").trim()
            // P0 security: пароль не принимается по открытому HTTP — передаются только зеркало и логин.
            activeToken = ""
            activePin = ""
            onLoginReceived(username, "", mirror)
            sendResponse(s, 200, "application/json", """{"ok":true}""")
            scheduler.schedule({ stop() }, 1, TimeUnit.SECONDS)
          }
          "/api/subtitles" -> {
            val rawName = URLDecoder.decode(headers["x-air-filename"] ?: "subtitle.srt", "UTF-8")
            val safeName = File(rawName).name.replace(Regex("[^a-zA-Z0-9._\\-а-яА-ЯёЁ ]"), "_")
            val ext = "." + safeName.substringAfterLast('.', "").lowercase()
            if (!ALLOWED_EXTS.contains(ext)) {
              sendResponse(s, 400, "application/json", """{"ok":false,"error":"Unsupported file extension"}""")
              return
            }
            cleanupTempSubtitles()
            val dir = File(context.cacheDir, "air-subtitles").apply { mkdirs() }
            val outFile = File(dir, "${System.currentTimeMillis()}_$safeName")
            outFile.writeBytes(body)
            onSubtitleReceived(outFile.absolutePath, safeName)
            sendResponse(s, 200, "application/json", """{"ok":true,"filename":"$safeName"}""")
          }
          "/api/handoff" -> {
            val json = JSONObject(String(body, Charsets.UTF_8))
            val url = json.optString("url", "").trim()
            val positionSec = json.optDouble("positionSec", 0.0)
            onHandoffReceived(url, positionSec)
            sendResponse(s, 200, "application/json", """{"ok":true}""")
          }
          else -> sendResponse(s, 404, "application/json", """{"ok":false,"error":"Not found"}""")
        }
        return
      }

      sendResponse(s, 404, "text/plain", "Not Found")
    }
  }

  private fun isAuthorized(token: String, pin: String): Boolean {
    if (activeToken.isEmpty()) return false
    return (token.isNotEmpty() && token == activeToken) || (pin.isNotEmpty() && pin == activePin)
  }

  private fun readLine(input: BufferedInputStream): String? {
    val out = ByteArrayOutputStream()
    var prev = -1
    while (true) {
      val b = input.read()
      if (b == -1) return if (out.size() == 0) null else out.toString("UTF-8")
      if (b == '\n'.code) {
        val bytes = out.toByteArray()
        val len = if (prev == '\r'.code && bytes.isNotEmpty()) bytes.size - 1 else bytes.size
        return String(bytes, 0, len, Charsets.UTF_8)
      }
      out.write(b)
      prev = b
    }
  }

  private fun readExactBytes(input: BufferedInputStream, length: Int): ByteArray {
    val buf = ByteArray(length)
    var offset = 0
    while (offset < length) {
      val read = input.read(buf, offset, length - offset)
      if (read <= 0) break
      offset += read
    }
    return buf
  }

  private fun parseQuery(qs: String): Map<String, String> {
    if (qs.isBlank()) return emptyMap()
    return qs.split("&").mapNotNull { pair ->
      val idx = pair.indexOf('=')
      if (idx <= 0) null
      else URLDecoder.decode(pair.substring(0, idx), "UTF-8") to
        URLDecoder.decode(pair.substring(idx + 1), "UTF-8")
    }.toMap()
  }

  private fun sendResponse(socket: Socket, code: Int, contentType: String, body: String) {
    val bytes = body.toByteArray(Charsets.UTF_8)
    val header = "HTTP/1.1 $code OK\r\n" +
      "Content-Type: $contentType\r\n" +
      "Content-Length: ${bytes.size}\r\n" +
      "Connection: close\r\n\r\n"
    socket.getOutputStream().apply {
      write(header.toByteArray(Charsets.UTF_8))
      write(bytes)
      flush()
    }
  }

  private fun detectLocalIpv4(): String? {
    val interfaces = NetworkInterface.getNetworkInterfaces() ?: return null
    for (ni in interfaces) {
      if (!ni.isUp || ni.isLoopback) continue
      for (addr in ni.inetAddresses) {
        if (addr is Inet4Address && !addr.isLoopbackAddress) {
          return addr.hostAddress
        }
      }
    }
    return null
  }

  private fun buildHtmlPage(mode: String, tokenInQuery: String): String {
    val pinBlock = if (tokenInQuery.isEmpty()) {
      """<label>PIN-код с экрана ТВ (6 цифр)</label><input id="pin" maxlength="6" placeholder="123456" inputmode="numeric"/>"""
    } else ""

    return """<!DOCTYPE html>
<html lang="ru"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>HDrezka Air — Локальное подключение</title>
<style>
body{font-family:system-ui,sans-serif;background:#0e0f12;color:#f3f4f6;margin:0;padding:24px;display:flex;justify-content:center}
.card{width:100%;max-width:440px;background:#181a20;border:1px solid #2b2f3a;border-radius:14px;padding:20px}
h1{font-size:20px;margin:0 0 12px}label{display:block;font-size:13px;color:#9ca3af;margin:12px 0 4px}
input,button{width:100%;box-sizing:border-box;padding:11px 12px;border-radius:10px;border:1px solid #313644;background:#0f1116;color:#fff;font-size:15px}
button{margin-top:16px;background:linear-gradient(115deg,#fb531e 0%,#f33757 100%);border:none;font-weight:600;cursor:pointer}
.status{margin-top:12px;font-size:14px;color:#34d399}
</style></head><body><div class="card">
<h1>HDrezka Air (LAN)</h1>
$pinBlock
<div id="app"></div><div id="status" class="status"></div>
</div><script>
const token = ${JSONObject.quote(tokenInQuery)};
const mode = ${JSONObject.quote(mode)};
const authHeaders = () => {
  const h = {};
  if (token) h['X-Air-Token'] = token;
  const pinEl = document.getElementById('pin');
  if (pinEl && pinEl.value) h['X-Air-Pin'] = pinEl.value.trim();
  return h;
};
const app = document.getElementById('app');
const st = document.getElementById('status');
if (mode === 'subtitles') {
  app.innerHTML = '<label>Файл субтитров (.srt, .vtt, .ass, .ssa, .zip)</label><input id="file" type="file" accept=".srt,.vtt,.ass,.ssa,.ttml,.zip"/><button id="send">Отправить на ТВ</button>';
  document.getElementById('send').onclick = async () => {
    const f = document.getElementById('file').files[0];
    if (!f) return;
    const r = await fetch('/api/subtitles', { method:'POST', headers:{...authHeaders(),'X-Air-Filename':encodeURIComponent(f.name)}, body:f });
    st.textContent = r.ok ? 'Субтитры отправлены на ТВ!' : 'Ошибка отправки (проверьте PIN и формат).';
  };
} else if (mode === 'handoff') {
  app.innerHTML = '<label>Ссылка на фильм/сериал</label><input id="url" placeholder="https://..."/><label>Отметка времени (сек или мм:сс)</label><input id="pos" placeholder="05:30 или 330"/><button id="send">Продолжить на ТВ</button>';
  document.getElementById('send').onclick = async () => {
    const raw = (document.getElementById('pos').value || '0').trim();
    const parts = raw.split(':').map(Number);
    const sec = parts.length === 2 ? (parts[0]*60 + parts[1]) : parts.length === 3 ? (parts[0]*3600 + parts[1]*60 + parts[2]) : (Number(raw) || 0);
    const r = await fetch('/api/handoff', { method:'POST', headers:{...authHeaders(),'Content-Type':'application/json'}, body:JSON.stringify({url:document.getElementById('url').value,positionSec:sec}) });
    st.textContent = r.ok ? 'Отправлено на ТВ! Открываю на ' + sec + ' сек...' : 'Ошибка (проверьте PIN-код).';
  };
} else {
  app.innerHTML = '<label>Логин / Email</label><input id="user" autocomplete="username"/><label>Зеркало HTTPS (опционально)</label><input id="mirror" placeholder="https://..."/><p style="font-size:12px;color:#9ca3af;margin-top:8px">Для безопасности пароль не передаётся по HTTP — введите его на экране ТВ после отправки.</p><button id="send">Отправить на ТВ</button>';
  document.getElementById('send').onclick = async () => {
    const r = await fetch('/api/login', { method:'POST', headers:{...authHeaders(),'Content-Type':'application/json'}, body:JSON.stringify({username:document.getElementById('user').value,mirror:document.getElementById('mirror').value}) });
    st.textContent = r.ok ? 'Логин и зеркало отправлены на ТВ! Введите пароль на ТВ.' : 'Ошибка (проверьте PIN-код или обновите QR на ТВ).';
  };
}
</script></body></html>"""
  }
}
