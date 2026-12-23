import qrcode from 'qrcode-generator';

const QUIET_ZONE_MODULES = 4;

/**
 * Генерирует SVG-путь QR-кода (единый Path — быстро рендерится даже на слабых Android TV).
 */
export function buildQrSvgData(value: string): { path: string; moduleCount: number } {
  const qr = qrcode(0, 'M');
  qr.addData(value);
  qr.make();

  const count = qr.getModuleCount();
  const segments: string[] = [];

  for (let row = 0; row < count; row += 1) {
    for (let col = 0; col < count; col += 1) {
      if (qr.isDark(row, col)) {
        const x = col + QUIET_ZONE_MODULES;
        const y = row + QUIET_ZONE_MODULES;
        segments.push(`M${x},${y}h1v1h-1z`);
      }
    }
  }

  return {
    path: segments.join(''),
    moduleCount: count + QUIET_ZONE_MODULES * 2,
  };
}
