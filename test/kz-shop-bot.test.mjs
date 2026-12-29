import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectReceiptBuffer } from '../kz-shop-bot.mjs';

test('receipt detector accepts only supported signatures and the 5 MB cap', () => {
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46]);
  const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const webp = Buffer.from('RIFF0000WEBP', 'ascii');
  const pdf = Buffer.from('%PDF-1.7', 'ascii');

  assert.equal(detectReceiptBuffer(jpeg)?.mime, 'image/jpeg');
  assert.equal(detectReceiptBuffer(png)?.mime, 'image/png');
  assert.equal(detectReceiptBuffer(webp)?.mime, 'image/webp');
  assert.equal(detectReceiptBuffer(pdf)?.mime, 'application/pdf');
  assert.equal(detectReceiptBuffer(Buffer.from('plain text')), null);
  assert.equal(detectReceiptBuffer(Buffer.alloc(5 * 1024 * 1024 + 1)), null);
});
