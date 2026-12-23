import assert from 'node:assert/strict';
import test from 'node:test';

import { buildQrSvgData } from '../src/air/components/qrSvg';

test('buildQrSvgData generates valid non-empty SVG path with quiet zone', () => {
  const url = 'http://192.168.8.147:41234/?mode=login&token=0123456789abcdef0123456789abcdef';
  const { path, moduleCount } = buildQrSvgData(url);

  assert.ok(moduleCount >= 29 + 8, `expected moduleCount >= 37, got ${moduleCount}`);
  assert.ok(path.startsWith('M'), 'SVG path should start with Move command');
  assert.ok(path.includes('h1v1h-1z'), 'SVG path should contain 1x1 module rects');
  assert.ok(path.length > 500, 'QR path should encode full URL payload');
});
