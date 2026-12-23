/**
 * Лёгкий парсер субтитров (SRT / VTT / ASS / SSA) в массив реплик для мгновенного
 * отображения, сдвига задержки (`offsetMs`), коррекции FPS и двойных субтитров
 * без перезагрузки видеопотока Media3.
 */

export interface AirSubtitleCue {
  readonly startSec: number;
  readonly endSec: number;
  readonly text: string;
}

export type AirFpsPreset = '1:1' | '23.976->25' | '25->23.976';

export function getFpsRatio(preset: AirFpsPreset): number {
  switch (preset) {
    case '23.976->25':
      return 23.976 / 25;
    case '25->23.976':
      return 25 / 23.976;
    case '1:1':
    default:
      return 1;
  }
}

function parseHmsToSec(hh: string, mm: string, ss: string, frac: string): number {
  const padded = frac.length === 2 ? `${frac}0` : frac.padEnd(3, '0').slice(0, 3);

  return Number(hh) * 3600 + Number(mm) * 60 + Number(ss) + Number(padded) / 1000;
}

function cleanCueText(raw: string): string {
  return raw
    .replace(/\\N|\\n/g, '\n')
    .replace(/\{[^}]*\}/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/\r/g, '')
    .trim();
}

/**
 * Парсит SRT / WebVTT текст в отсортированный список реплик.
 */
export function parseSrtOrVttCues(content: string): AirSubtitleCue[] {
  const normalized = content.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const blocks = normalized.split(/\n{2,}/);
  const cues: AirSubtitleCue[] = [];

  const timeLineRe =
    /(?:(\d{1,2}):)?(\d{2}):(\d{2})[,.](\d{2,3})\s*-->\s*(?:(\d{1,2}):)?(\d{2}):(\d{2})[,.](\d{2,3})/;

  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    if (lines.length === 0) {
      continue;
    }

    const timeIdx = lines.findIndex((l) => timeLineRe.test(l));
    if (timeIdx === -1) {
      continue;
    }

    const match = lines[timeIdx].match(timeLineRe);
    if (!match) {
      continue;
    }

    const startSec = parseHmsToSec(match[1] ?? '0', match[2], match[3], match[4]);
    const endSec = parseHmsToSec(match[5] ?? '0', match[6], match[7], match[8]);
    const text = cleanCueText(lines.slice(timeIdx + 1).join('\n'));

    if (text && endSec > startSec) {
      cues.push({ startSec, endSec, text });
    }
  }

  return cues.sort((a, b) => a.startSec - b.startSec);
}

/**
 * Парсит ASS / SSA (`Dialogue:`) в отсортированный список реплик.
 */
export function parseAssOrSsaCues(content: string): AirSubtitleCue[] {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const cues: AirSubtitleCue[] = [];
  const assTimeRe = /(\d+):(\d{2}):(\d{2})\.(\d{2})/;

  for (const line of lines) {
    if (!line.startsWith('Dialogue:')) {
      continue;
    }

    const body = line.slice('Dialogue:'.length);
    const parts = body.split(',');
    if (parts.length < 10) {
      continue;
    }

    const startMatch = parts[1].trim().match(assTimeRe);
    const endMatch = parts[2].trim().match(assTimeRe);
    if (!startMatch || !endMatch) {
      continue;
    }

    const startSec = parseHmsToSec(startMatch[1], startMatch[2], startMatch[3], startMatch[4]);
    const endSec = parseHmsToSec(endMatch[1], endMatch[2], endMatch[3], endMatch[4]);
    const text = cleanCueText(parts.slice(9).join(','));

    if (text && endSec > startSec) {
      cues.push({ startSec, endSec, text });
    }
  }

  return cues.sort((a, b) => a.startSec - b.startSec);
}

/**
 * Универсальный парсер: автоматически определяет ASS/SSA или SRT/VTT.
 */
export function parseSubtitleCues(content: string, filenameHint = ''): AirSubtitleCue[] {
  const lower = filenameHint.toLowerCase();
  if (lower.endsWith('.ass') || lower.endsWith('.ssa') || content.includes('[Events]')) {
    return parseAssOrSsaCues(content);
  }

  return parseSrtOrVttCues(content);
}

/**
 * Находит активную реплику в момент `currentTimeSec` с учётом задержки `offsetMs`
 * и пересчёта FPS (`fpsPreset`). Использует бинарный поиск — O(log N).
 */
export function findActiveSubtitleText(
  cues: readonly AirSubtitleCue[],
  currentTimeSec: number,
  offsetMs = 0,
  fpsPreset: AirFpsPreset = '1:1'
): string | null {
  if (cues.length === 0) {
    return null;
  }

  const ratio = getFpsRatio(fpsPreset);
  const adjustedTime = (currentTimeSec - offsetMs / 1000) / ratio;

  let lo = 0;
  let hi = cues.length - 1;
  let candidate = -1;

  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (cues[mid].startSec <= adjustedTime) {
      candidate = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  if (candidate === -1) {
    return null;
  }

  // Сканируем назад от `candidate`, чтобы не потерять длинные перекрывающиеся реплики
  // (например, вывески/ASS-субтитры, поверх которых прошло 4+ коротких реплик).
  const activeTexts: string[] = [];
  for (let i = 0; i <= candidate; i += 1) {
    const cue = cues[i];
    if (adjustedTime >= cue.startSec && adjustedTime <= cue.endSec) {
      activeTexts.push(cue.text);
    }
  }

  return activeTexts.length > 0 ? activeTexts.join('\n') : null;
}
