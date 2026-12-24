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
 * - QR-код для телефона: `http://<tv-ip>:<port>/#k=<one-time-key>` (вход в 1 шаг).
 * - Короткий URL для ПК: `http://<tv-ip>:<port>` + одноразовый 6-значный PIN с экрана ТВ.
 * - Маршруты: `/api/login` (логин/пароль/зеркало), `/api/subtitles` (загрузка файла),
 *   `/api/handoff` (передача ссылки и точной секунды просмотра между браузером и ТВ).
 *
 * Безопасность:
 * - Запускается только по запросу пользователя и автоостанавливается через 5 минут.
 * - Лимит тела запроса 5 МБ, проверка расширений файлов, пароли не логируются.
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

  @Volatile private var login: LoginEnvelope? = null
  @Volatile private var labels = "{}"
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
  fun start(mode: String, strings: Map<String, String>): LanBridgeSession {
    stop()

    require(mode in setOf("login", "handoff", "subtitles"))
    labels = JSONObject(strings).toString().replace("<", "\\u003c")
    val ip = detectLocalIpv4() ?: error("LAN_UNAVAILABLE")
    val socket = ServerSocket(0, 8, java.net.InetAddress.getByName(ip))
    val port = socket.localPort
    val tokenBytes = ByteArray(16).also { random.nextBytes(it) }
    val token = tokenBytes.joinToString("") { "%02x".format(it) }
    val pin = random.nextInt(1_000_000).toString().padStart(6, '0')
    login = if (mode == "login") LoginEnvelope(tokenBytes, pin) else null

    serverSocket = socket
    activeMode = mode
    activeToken = token
    activePin = pin
    failedAuthAttempts = 0

    autoStopFuture = scheduler.schedule({ stopSession(socket) }, AUTO_STOP_MINUTES, TimeUnit.MINUTES)

    executor.execute {
      while (!socket.isClosed) {
        try {
          val client = socket.accept()
          executor.execute { runCatching { handleClient(client, socket, mode) } }
        } catch (_: Exception) {
          break
        }
      }
    }

    val shortUrl = "http://$ip:$port"
    val qrUrl = "$shortUrl/#k=$token"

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
  private fun stopSession(owner: ServerSocket) {
    if (serverSocket === owner) stop()
  }

  @Synchronized
  fun stop() {
    autoStopFuture?.cancel(false)
    autoStopFuture = null
    login = null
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

  private fun handleClient(socket: Socket, owner: ServerSocket, defaultMode: String) {
    socket.use { s ->
      s.soTimeout = 15_000
      val input = BufferedInputStream(s.getInputStream())
      val requestLine = readLine(input) ?: return
      val parts = requestLine.split(" ")
      if (parts.size < 2) return

      val method = parts[0].uppercase()
      val fullPath = parts[1]
      val path = fullPath.substringBefore("?")
      if (serverSocket !== owner) return

      val headers = mutableMapOf<String, String>()
      while (true) {
        if (headers.size > 64) return
        val line = readLine(input) ?: break
        if (line.isEmpty()) break
        val idx = line.indexOf(':')
        if (idx > 0) {
          headers[line.substring(0, idx).trim().lowercase()] = line.substring(idx + 1).trim()
        }
      }

      if (method == "GET" && path in setOf("/forge.min.js", "/air-login.js")) {
        val script = context.assets.open(path.drop(1)).bufferedReader().use { it.readText() }
        sendResponse(s, 200, "application/javascript", script)
        return
      }
      if (method == "GET" && path in setOf("/", "/login", "/subtitles", "/handoff")) {
        sendResponse(s, 200, "text/html; charset=utf-8", buildHtmlPage(defaultMode))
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
        if (serverSocket !== owner) return
        if (path == "/api/login") {
          val session = login ?: return
          val json = runCatching { session.open(body) }.getOrNull()
          synchronized(this) {
            if (owner !== serverSocket || login !== session) return
            if (json == null) {
              reject(s, owner)
              return
            }
            login = null
            activeToken = ""
            activePin = ""
            activeMode = ""
            onLoginReceived(json.getString("username").trim(), json.getString("password"), json.getString("mirror"))
            stopSession(owner)
          }
          sendResponse(s, 200, "application/json", """{"ok":true}""")
          return
        }
        if (!isAuthorized(headers["x-air-token"].orEmpty(), headers["x-air-pin"].orEmpty())) {
          reject(s, owner)
          return
        }
        when (path) {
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

  @Synchronized
  private fun reject(socket: Socket, owner: ServerSocket) {
    if (serverSocket !== owner) return
    if (++failedAuthAttempts >= MAX_AUTH_FAILURES) stopSession(owner)
    sendResponse(socket, 403, "application/json", """{"ok":false}""")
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
      if (out.size() > 8192) return null
      out.write(b)
      prev = b
    }
  }

  private fun readExactBytes(input: BufferedInputStream, length: Int): ByteArray {
    val buf = ByteArray(length)
    var offset = 0
    while (offset < length) {
      val read = input.read(buf, offset, length - offset)
      if (read <= 0) throw java.io.EOFException()
      offset += read
    }
    return buf
  }

  private fun sendResponse(socket: Socket, code: Int, contentType: String, body: String) {
    val bytes = body.toByteArray(Charsets.UTF_8)
    val header = "HTTP/1.1 $code OK\r\n" +
      "Content-Type: $contentType\r\n" +
      "Content-Length: ${bytes.size}\r\n" +
      "Cache-Control: no-store\r\n" +
      "Referrer-Policy: no-referrer\r\n" +
      "X-Frame-Options: DENY\r\n" +
      "Connection: close\r\n\r\n"
    socket.getOutputStream().apply {
      write(header.toByteArray(Charsets.UTF_8))
      write(bytes)
      flush()
    }
  }

  private fun detectLocalIpv4(): String? {
    val interfaces = NetworkInterface.getNetworkInterfaces() ?: return null
    return interfaces.toList().filter { it.isUp && !it.isLoopback }
      .sortedBy { if (it.name.startsWith("wlan") || it.name.startsWith("eth")) 0 else 1 }
      .flatMap { it.inetAddresses.toList() }
      .firstOrNull { it is Inet4Address && it.isSiteLocalAddress }?.hostAddress
  }

  private fun buildHtmlPage(mode: String): String {
    val scripts = if (mode == "login")
      """<script src="/forge.min.js"></script><script src="/air-login.js"></script>""" else ""
    return """<!DOCTYPE html>
<html lang="ru"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>HDrezka Air</title>
<style>
body{font-family:system-ui,sans-serif;background:#0e0f12;color:#f3f4f6;margin:0;padding:24px;display:flex;justify-content:center}
.card{width:100%;max-width:440px;background:#181a20;border:1px solid #2b2f3a;border-radius:14px;padding:20px}
h1{font-size:20px;margin:0 0 12px}label{display:block;font-size:13px;color:#9ca3af;margin:12px 0 4px}
input,button{width:100%;box-sizing:border-box;padding:11px 12px;border-radius:10px;border:1px solid #313644;background:#0f1116;color:#fff;font-size:15px}
button{margin-top:16px;background:linear-gradient(115deg,#fb531e 0%,#f33757 100%);border:none;font-weight:600;cursor:pointer}
.status{margin-top:12px;font-size:14px;color:#34d399}
</style></head><body><div class="card">
<h1>HDrezka Air (LAN)</h1>
<div id="app"></div><div id="status" class="status"></div>
</div>$scripts<script>
const l = $labels;
document.documentElement.lang = l.lang;
const token = new URLSearchParams(location.hash.slice(1)).get('k') || '';
history.replaceState(null, '', '/');
const mode = '${mode}';
const app = document.getElementById('app');
const st = document.getElementById('status');
function field(id,type='text') {
  const label = document.createElement('label');
  label.textContent = l[id];
  const el = document.createElement('input');
  el.type = type;
  el.autocomplete = 'off';
  app.append(label,el);
  return el;
}
const pin = token ? null : field('pin','password');
const login = mode === 'login';
const user = login && field('user');
const password = login && field('password','password');
const mirror = login && field('mirror','url');
const file = mode === 'subtitles' && field('file','file');
const url = mode === 'handoff' && field('url','url');
const pos = url && field('pos');
const send = document.createElement('button');
send.textContent = l.send;
app.append(send);
if (login) st.textContent = l.trust;
send.onclick = async () => {
  send.disabled = true;
  try {
    const headers = {};
    let body;
    if (login) {
      body = sealLogin({username:user.value.trim(),password:password.value,mirror:mirror.value.trim(),
        pin:pin ? pin.value : ''}, token, ${JSONObject.quote(login?.pem.orEmpty())});
      password.value = '';
    } else {
      if (token) headers['X-Air-Token'] = token;
      else headers['X-Air-Pin'] = pin.value;
      if (file) {
        body = file.files[0];
        headers['X-Air-Filename'] = encodeURIComponent(body.name);
      } else {
        const sec = pos.value.split(':').reduce((n,x) => n*60+Number(x),0);
        if (!Number.isFinite(sec) || sec < 0 || sec > 86400) throw Error();
        body = JSON.stringify({url:url.value,positionSec:sec});
      }
    }
    const result = await fetch('/api/'+mode,{method:'POST',headers,body});
    if (!result.ok) throw Error();
    st.textContent = l.sent;
  } catch {
    st.textContent = l.failed;
    send.disabled = false;
  }
};
</script></body></html>"""
  }
}
