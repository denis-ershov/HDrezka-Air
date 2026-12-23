import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { File, Paths } from 'expo-file-system';
import { t } from 'i18n/translate';
import { ApkInstaller } from 'Modules/react-native-apk-installer';
import { Alert, Platform } from 'react-native';
import { wait } from 'Util/Misc';

/**
 * Установщик обновлений HDrezka Air.
 * Использует штатный `expo-file-system` (во внутренний `Paths.document`, доступный
 * FileProvider-у модуля `react-native-apk-installer`) без `MANAGE_EXTERNAL_STORAGE`
 * и без удалённого `react-native-background-downloader`.
 */
export class Installer {
  private static readonly APK_NAME = 'hdrezka-air-update.apk';

  static async downloadAndInstallApk(
    url: string,
    onProgress?: (received: number, total: number) => void,
    expectedSha256?: string
  ): Promise<boolean> {
    if (Platform.OS !== 'android') {
      Alert.alert(t('Error'), t('APK installation is only supported on Android'));

      return false;
    }

    try {
      const grantedInstall = await ApkInstaller.haveUnknownAppSourcesPermission();
      if (!grantedInstall) {
        ApkInstaller.showUnknownAppSourcesPermission();

        return false;
      }

      if (onProgress) {
        onProgress(5, 100);
      }

      const apkPath = await this.downloadApk(url);

      if (expectedSha256) {
        const apkBytes = await new File(`file://${apkPath}`).bytes();
        const actualSha256 = bytesToHex(sha256(apkBytes)).toLowerCase();
        if (actualSha256 !== expectedSha256.trim().toLowerCase()) {
          this.cleanupApk();
          throw new Error('SHA-256 checksum mismatch for downloaded APK');
        }
      }

      if (onProgress) {
        onProgress(100, 100);
      }

      await wait(500);

      return this.installApk(apkPath);
    } catch (error) {
      const errorMessage = (error as Error).message;

      Alert.alert('Error', `Failed to install APK: ${errorMessage}`);

      return false;
    }
  }

  static cleanupApk(): void {
    if (Platform.OS !== 'android') {
      return;
    }

    try {
      const file = Installer.getApkFile();

      if (file.exists) {
        file.delete();
      }
    } catch {
      // Старый APK будет перезаписан при следующей загрузке.
    }
  }

  private static getApkFile(): File {
    return new File(Paths.document, Installer.APK_NAME);
  }

  private static async downloadApk(url: string): Promise<string> {
    const destination = Installer.getApkFile();

    if (destination.exists) {
      destination.delete();
    }

    const downloaded = await File.downloadFileAsync(url, destination, {
      idempotent: true,
    });

    return downloaded.uri.replace(/^file:\/\//, '');
  }

  private static async installApk(apkPath: string): Promise<boolean> {
    try {
      if (!new File(`file://${apkPath}`).exists) {
        throw new Error('APK file not found');
      }

      await ApkInstaller.install(apkPath);

      return false;
    } catch (error) {
      console.error(error);

      return false;
    }
  }
}
