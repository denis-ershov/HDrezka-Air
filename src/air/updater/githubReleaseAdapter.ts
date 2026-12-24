/**
 * Адаптер GitHub Releases (`denis-ershov/HDrezka-Air`) к существующему
 * интерфейсу `UpdateInterface` для сохранения совместимости с UI `AppUpdater`.
 */

import { UpdateInterface } from 'Type/Update.interface';

import { AIR_GITHUB_RELEASES_API, GitHubReleaseResponse } from './releaseSelector';

const KNOWN_ABIS = ['arm64-v8a', 'armeabi-v7a', 'x86_64', 'x86'] as const;

export function githubReleaseToUpdateInterface(
  release: GitHubReleaseResponse
): UpdateInterface | null {
  const apkAssets = (release.assets ?? []).filter(
    (asset) => asset.name.toLowerCase().endsWith('.apk')
  );

  if (apkAssets.length === 0) {
    return null;
  }

  const downloadAndroidUrls: Record<string, string> = {};

  for (const abi of KNOWN_ABIS) {
    const match = apkAssets.find((asset) => asset.name.toLowerCase().includes(abi));

    if (match) {
      downloadAndroidUrls[abi] = match.browser_download_url;
    }
  }

  const universal = apkAssets.find(
    (asset) => asset.name.toLowerCase().includes('universal')
  );
  const checksums = (release.assets ?? []).find(
    (asset) => asset.name.toLowerCase().includes('sha256')
  );
  const fallbackUrl =
    universal?.browser_download_url ??
    downloadAndroidUrls['arm64-v8a'] ??
    apkAssets[0].browser_download_url;

  return {
    versionName: release.tag_name.replace(/^v/i, ''),
    description: release.body ?? '',
    downloadAndroidUrl: fallbackUrl,
    downloadAndroidUrls:
      Object.keys(downloadAndroidUrls).length > 0 ? downloadAndroidUrls : undefined,
    checksumsUrl: checksums?.browser_download_url,
  };
}

export async function fetchLatestAirRelease(): Promise<UpdateInterface | null> {
  const response = await fetch(AIR_GITHUB_RELEASES_API, {
    headers: {
      Accept: 'application/vnd.github+json',
    },
  });

  if (!response.ok) {
    return null;
  }

  const release = (await response.json()) as GitHubReleaseResponse;

  return githubReleaseToUpdateInterface(release);
}
