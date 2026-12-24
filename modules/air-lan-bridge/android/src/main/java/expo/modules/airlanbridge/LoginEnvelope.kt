package expo.modules.airlanbridge

import android.util.Base64
import org.json.JSONObject
import java.net.URI
import java.security.KeyPairGenerator
import java.security.spec.MGF1ParameterSpec
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.OAEPParameterSpec
import javax.crypto.spec.PSource
import javax.crypto.spec.SecretKeySpec

internal class LoginEnvelope(private val qrKey: ByteArray, private val pin: String) {
  private val keys by lazy { KeyPairGenerator.getInstance("RSA").apply { initialize(2048) }.generateKeyPair() }
  val pem: String get() = "-----BEGIN PUBLIC KEY-----\n" +
    Base64.encodeToString(keys.public.encoded, Base64.NO_WRAP) + "\n-----END PUBLIC KEY-----"

  fun open(bytes: ByteArray): JSONObject {
    val envelope = JSONObject(String(bytes, Charsets.UTF_8))
    val wrapped = envelope.getString("wrapped")
    val key = if (wrapped.isEmpty()) qrKey else {
      val rsa = Cipher.getInstance("RSA/ECB/OAEPPadding")
      val spec = OAEPParameterSpec("SHA-256", "MGF1", MGF1ParameterSpec.SHA256, PSource.PSpecified.DEFAULT)
      rsa.init(Cipher.DECRYPT_MODE, keys.private, spec)
      rsa.doFinal(Base64.decode(wrapped, Base64.NO_WRAP)).also { require(it.size == 32) }
    }
    val iv = Base64.decode(envelope.getString("iv"), Base64.NO_WRAP)
    require(iv.size == 12)
    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
    cipher.init(Cipher.DECRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(128, iv))
    val plain = cipher.doFinal(Base64.decode(envelope.getString("data"), Base64.NO_WRAP))
    try {
      val credentials = JSONObject(String(plain, Charsets.UTF_8))
      require(wrapped.isEmpty() || credentials.getString("pin") == pin)
      require(credentials.getString("username").isNotBlank() && credentials.getString("password").isNotEmpty())
      val mirror = credentials.getString("mirror")
      if (mirror.isNotEmpty()) {
        val url = URI(mirror)
        require(url.scheme == "https" && !url.host.isNullOrEmpty() && url.userInfo == null &&
          url.query == null && url.fragment == null && (url.path.isNullOrEmpty() || url.path == "/"))
      }
      return credentials
    } finally {
      plain.fill(0)
    }
  }
}
