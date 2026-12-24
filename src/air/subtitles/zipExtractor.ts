import { detectSubtitleFormat, matchEpisodeSubtitleFile } from 'Air/subtitles/subtitleCore';

/**
 * Безопасный валидатор и распаковщик ZIP-архивов субтитров HDrezka Air (Этап C).
 * Ограничения безопасности (защита от zip-bomb и path traversal):
 * - Максимальный размер архива: 5 МБ.
 * - Максимальный суммарный распакованный размер: 15 МБ.
 * - Максимум файлов в архиве: 100.
 * - Запрещены вложенные .zip, `..` и абсолютные пути.
 */

export const ZIP_MAX_ARCHIVE_BYTES = 5 * 1024 * 1024;
export const ZIP_MAX_UNCOMPRESSED_BYTES = 15 * 1024 * 1024;
export const ZIP_MAX_ENTRIES = 100;

export async function readSubtitleResponse(response: Response): Promise<Uint8Array> {
  const size = Number(response.headers.get('content-length'));
  if (!response.ok || !response.body || size > ZIP_MAX_ARCHIVE_BYTES) {
    await response.body?.cancel();
    throw new Error(size > ZIP_MAX_ARCHIVE_BYTES ? 'SUBTITLE_SIZE_LIMIT' : 'SUBTITLE_DOWNLOAD_FAILED');
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      total += value.byteLength;
      if (total > ZIP_MAX_ARCHIVE_BYTES) {
        await reader.cancel();
        throw new Error('SUBTITLE_SIZE_LIMIT');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return bytes;
}

export interface ZipSubtitleEntry {
  readonly name: string;
  readonly compressionMethod: number;
  readonly compressedSize: number;
  readonly uncompressedSize: number;
  readonly localHeaderOffset: number;
}

export function isSafeZipEntryPath(entryName: string): boolean {
  if (!entryName || entryName.length > 260) {
    return false;
  }
  const normalized = entryName.replace(/\\/g, '/');
  if (normalized.includes(':') || normalized.startsWith('/')
      || normalized.includes('../') || normalized.endsWith('/..') || normalized === '..') {
    return false;
  }
  if (normalized.toLowerCase().endsWith('.zip')) {
    return false;
  }

  return detectSubtitleFormat(normalized) !== null;
}

function readUInt16LE(buf: Uint8Array, offset: number): number {
  return buf[offset] | (buf[offset + 1] << 8);
}

function readUInt32LE(buf: Uint8Array, offset: number): number {
  return (
    (buf[offset]
      | (buf[offset + 1] << 8)
      | (buf[offset + 2] << 16)
      | (buf[offset + 3] << 24))
    >>> 0
  );
}

/**
 * Читает Central Directory ZIP-архива с жёсткими лимитами безопасности.
 */
export function listSafeSubtitleZipEntries(zipBytes: Uint8Array): ZipSubtitleEntry[] {
  if (zipBytes.length === 0 || zipBytes.length > ZIP_MAX_ARCHIVE_BYTES) {
    throw new Error('ZIP archive exceeds 5 MB limit or is empty');
  }

  // Ищем End of Central Directory (0x06054b50) с конца файла
  let eocdOffset = -1;
  const searchStart = Math.max(0, zipBytes.length - 65557);
  for (let i = zipBytes.length - 22; i >= searchStart; i -= 1) {
    if (readUInt32LE(zipBytes, i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('Invalid ZIP archive (missing EOCD)');
  }

  const totalEntries = readUInt16LE(zipBytes, eocdOffset + 10);
  if (totalEntries > ZIP_MAX_ENTRIES) {
    throw new Error(`ZIP archive has too many entries (${totalEntries} > ${ZIP_MAX_ENTRIES})`);
  }

  const cdOffset = readUInt32LE(zipBytes, eocdOffset + 16);
  const decoder = new TextDecoder('utf-8');
  const entries: ZipSubtitleEntry[] = [];
  let cursor = cdOffset;
  let totalUncompressed = 0;

  for (let i = 0; i < totalEntries; i += 1) {
    if (cursor + 46 > zipBytes.length || readUInt32LE(zipBytes, cursor) !== 0x02014b50) {
      throw new Error('Corrupted ZIP Central Directory');
    }

    const compressionMethod = readUInt16LE(zipBytes, cursor + 10);
    const compressedSize = readUInt32LE(zipBytes, cursor + 20);
    const uncompressedSize = readUInt32LE(zipBytes, cursor + 24);
    const nameLen = readUInt16LE(zipBytes, cursor + 28);
    const extraLen = readUInt16LE(zipBytes, cursor + 30);
    const commentLen = readUInt16LE(zipBytes, cursor + 32);
    const localHeaderOffset = readUInt32LE(zipBytes, cursor + 42);

    const name = decoder.decode(zipBytes.subarray(cursor + 46, cursor + 46 + nameLen));
    cursor += 46 + nameLen + extraLen + commentLen;

    totalUncompressed += uncompressedSize;
    if (totalUncompressed > ZIP_MAX_UNCOMPRESSED_BYTES) {
      throw new Error('ZIP uncompressed size exceeds 15 MB safety limit');
    }

    if (isSafeZipEntryPath(name)) {
      entries.push({
        name,
        compressionMethod,
        compressedSize,
        uncompressedSize,
        localHeaderOffset,
      });
    }
  }

  return entries;
}

/**
 * Извлекает подходящий файл субтитров (Stored method 0; или Deflate при передаче `inflateRaw`)
 * с автоподбором серии `(season, episode)`.
 */
export function extractSubtitleFromZipBytes(
  zipBytes: Uint8Array,
  season?: number,
  episode?: number,
  inflateRaw?: (data: Uint8Array) => Uint8Array
): { filename: string; bytes: Uint8Array } | null {
  const entries = listSafeSubtitleZipEntries(zipBytes);
  if (entries.length === 0) {
    return null;
  }

  const matchedName =
    season && episode
      ? matchEpisodeSubtitleFile(entries.map((e) => e.name), season, episode)
      : null;

  const target = entries.find((e) => e.name === matchedName) ?? entries[0];
  const lfh = target.localHeaderOffset;

  if (lfh + 30 > zipBytes.length || readUInt32LE(zipBytes, lfh) !== 0x04034b50) {
    throw new Error('Corrupted ZIP local file header');
  }

  const nameLen = readUInt16LE(zipBytes, lfh + 26);
  const extraLen = readUInt16LE(zipBytes, lfh + 28);
  const dataStart = lfh + 30 + nameLen + extraLen;
  if (dataStart + target.compressedSize > zipBytes.length
      || (target.compressionMethod === 0 && target.uncompressedSize !== target.compressedSize)) {
    throw new Error('Invalid ZIP entry size');
  }
  const rawPayload = zipBytes.subarray(dataStart, dataStart + target.compressedSize);

  if (target.compressionMethod === 0) {
    return { filename: target.name, bytes: rawPayload };
  }

  if (target.compressionMethod === 8 && inflateRaw) {
    return { filename: target.name, bytes: inflateRaw(rawPayload) };
  }

  throw new Error(`Unsupported ZIP compression method ${target.compressionMethod}`);
}
