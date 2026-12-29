import { createHash } from 'crypto';
import { sha256 } from '../sha256';

it.each(['', 'a', 'é 日本', 'x'.repeat(55), 'x'.repeat(56), 'x'.repeat(64), 'long '.repeat(5000)])('gives what Node gives (%#)', (text) => {
  expect(sha256(text)).toBe(createHash('sha256').update(text).digest('hex'));
});
