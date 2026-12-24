package expo.modules.airlanbridge

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Хранит уникальный ключ MMKV из 16 случайных байт, обёрнутый через Android Keystore (AES-GCM).
 * Используется для шифрования сессионных cookies, API-ключей субтитров и PIN.
 */
object AirLanKeystore {
  private const val KEYSTORE_PROVIDER = "AndroidKeyStore"
  private const val KEY_ALIAS = "hdrezka_air_mmkv_master_v1"
  private const val PREFS_NAME = "hdrezka_air_keystore_prefs"
  private const val PREF_WRAPPED_KEY = "wrapped_mmkv_key_v1"
  private const val PREF_IV = "wrapped_mmkv_iv_v1"

  @Synchronized
  fun getOrCreateStorageKey(context: Context): String {
    val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    val existingWrapped = prefs.getString(PREF_WRAPPED_KEY, null)
    val existingIv = prefs.getString(PREF_IV, null)

    val hasWrappedKey = existingWrapped != null || existingIv != null
    val masterKey = getOrCreateMasterKey(hasWrappedKey)
    if (hasWrappedKey) {
      // Никогда не перезаписываем данные при временной ошибке чтения или расшифровки.
      check(existingWrapped != null && existingIv != null)
      val cipher = Cipher.getInstance("AES/GCM/NoPadding")
      val iv = Base64.decode(existingIv, Base64.NO_WRAP)
      cipher.init(Cipher.DECRYPT_MODE, masterKey, GCMParameterSpec(128, iv))
      return String(cipher.doFinal(Base64.decode(existingWrapped, Base64.NO_WRAP)), Charsets.UTF_8)
    }

    val rawBytes = ByteArray(16).also { SecureRandom().nextBytes(it) }
    // The marker is wrapped with the key. Unmarked keys retain the original MMKV mode.
    val hexKey = "v2:" + rawBytes.joinToString("") { "%02x".format(it) }

    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
    cipher.init(Cipher.ENCRYPT_MODE, masterKey)
    val wrapped = cipher.doFinal(hexKey.toByteArray(Charsets.UTF_8))

    check(prefs.edit()
      .putString(PREF_WRAPPED_KEY, Base64.encodeToString(wrapped, Base64.NO_WRAP))
      .putString(PREF_IV, Base64.encodeToString(cipher.iv, Base64.NO_WRAP))
      .commit())

    return hexKey
  }

  private fun getOrCreateMasterKey(hasWrappedKey: Boolean): SecretKey {
    val ks = KeyStore.getInstance(KEYSTORE_PROVIDER).apply { load(null) }
    val existing = ks.getKey(KEY_ALIAS, null) as? SecretKey
    if (existing != null) {
      return existing
    }

    check(!hasWrappedKey) { "Keystore key unavailable" }
    val keyGen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE_PROVIDER)
    val spec = KeyGenParameterSpec.Builder(
      KEY_ALIAS,
      KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
    )
      .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
      .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
      .setKeySize(256)
      .build()
    keyGen.init(spec)
    return keyGen.generateKey()
  }
}
