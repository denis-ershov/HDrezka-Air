/**
 * Логика проверки обновлений HDrezka Air из GitHub Releases
 * (`denis-ershov/HDrezka-Air`) с автоподбором APK под ABI устройства.
 */

export const AIR_GITHUB_RELEASES_API =
  'https://api.github.com/repos/denis-ershov/HDrezka-Air/releases/latest';

export interface GitHubReleaseAsset {
  readonly name: string;
  readonly browser_download_url: string;
  readonly size: number;
}

export interface GitHubReleaseResponse {
  readonly tag_name: string;
  readonly name?: string;
  readonly body?: string;
  readonly html_url?: string;
  readonly assets?: GitHubReleaseAsset[];
}

export interface AirUpdateInfo {
  readonly versionName: string;
  readonly releaseNotes: string;
  readonly apkUrl: string;
  readonly apkName: string;
  readonly apkSizeBytes: number;
  readonly checksumsUrl?: string;
  readonly releasePageUrl?: string;
}

/**
 * Сравнивает две semver-строки (`v0.2.0` vs `0.1.5`).
 * Возвращает > 0 если `candidate` новее `current`, 0 если равны, < 0 если старее.
 */
export function compareSemver(candidate: string, current: string): number {
  const parse = (raw: string): number[] =>
    raw
      .trim()
      .replace(/^v/i, '')
      .split('-')[0]
      .split('.')
      .map((part) => {
        const n = Number.parseInt(part, 10);

        return Number.isFinite(n) ? n : 0;
      });

  const a = parse(candidate);
  const b = parse(current);
  const len = Math.max(a.length, b.length);

  for (let i = 0; i < len; i += 1) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0);

    if (diff !== 0) {
      return diff;
    }
  }

  return 0;
}

/**
 * Подбирает наиболее подходящий APK-файл из GitHub Release под поддерживаемые ABI устройства.
 * Приоритет: точное совпадение первого поддерживаемого ABI -> universal -> единственный APK.
 */
export function selectApkAssetForAbi(
  assets: readonly GitHubReleaseAsset[],
  supportedAbis: readonly string[]
): GitHubReleaseAsset | null {
  const apkAssets = assets.filter((asset) => asset.name.toLowerCase().endsWith('.apk'));

  if (apkAssets.length === 0) {
    return null;
  }

  for (const abi of supportedAbis) {
    const normalizedAbi = abi.toLowerCase();
    const match = apkAssets.find((asset) => asset.name.toLowerCase().includes(normalizedAbi));

    if (match) {
      return match;
    }
  }

  const universal = apkAssets.find((asset) => asset.name.toLowerCase().includes('universal'));

  if (universal) {
    return universal;
  }

  return apkAssets.length === 1 ? apkAssets[0] : null;
}

export function parseGitHubReleaseUpdate(
  release: GitHubReleaseResponse,
  supportedAbis: readonly string[]
): AirUpdateInfo | null {
  const assets = release.assets ?? [];
  const apk = selectApkAssetForAbi(assets, supportedAbis);

  if (!apk) {
    return null;
  }

  const checksums = assets.find((asset) => asset.name.toLowerCase().includes('sha256'));
  const versionName = release.tag_name.replace(/^v/i, '');

  return {
    versionName,
    releaseNotes: release.body ?? '',
    apkUrl: apk.browser_download_url,
    apkName: apk.name,
    apkSizeBytes: apk.size,
    checksumsUrl: checksums?.browser_download_url,
    releasePageUrl: release.html_url,
  };
}

/**
 * Извлекает ожидаемую SHA-256 контрольную сумму для указанного APK-файла (или URL)
 * из текста файла формата `sha256sum` (`<64-hex>  <filename>` или `<64-hex> *<filename>`).
 */
export function parseSha256ForAsset(
  checksumsText: string,
  apkUrlOrName: string
): string | null {
  const cleanTarget = apkUrlOrName
    .split('?')[0]
    .split('#')[0]
    .replace(/\\/g, '/')
    .split('/')
    .pop()
    ?.trim()
    .toLowerCase();

  if (!cleanTarget) {
    return null;
  }

  for (const rawLine of checksumsText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) {
      continue;
    }

    const match = /^([0-9a-fA-F]{64})\s+\*?(.+)$/.exec(line);
    if (!match) {
      continue;
    }

    const hash = match[1].toLowerCase();
    const fileName = match[2].trim().replace(/\\/g, '/').split('/').pop()?.toLowerCase();
    if (fileName === cleanTarget) {
      return hash;
    }
  }

  return null;
}
