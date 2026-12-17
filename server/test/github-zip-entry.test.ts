import { describe, it, expect } from 'vitest';
import { zipSync } from 'fflate';
import { readZipEntry } from '../src/adapters/github/zip-entry.js';

const NAME = 'devdigest-result.json';
const CAP = 1_048_576;
const enc = (s: string) => new TextEncoder().encode(s);

/** Rewrites the declared uncompressed size of every entry (local + central headers) — a forged zip. */
function forgeDeclaredSize(zip: Uint8Array, size: number): Uint8Array {
  const out = zip.slice();
  const view = new DataView(out.buffer);
  for (let o = 0; o + 4 <= out.length; o++) {
    const sig = view.getUint32(o, true);
    if (sig === 0x04034b50) view.setUint32(o + 22, size, true);
    if (sig === 0x02014b50) view.setUint32(o + 24, size, true);
  }
  return out;
}

describe('readZipEntry (artifact zips are untrusted)', () => {
  it('reads a deflated entry', () => {
    const zip = zipSync({ 'other.txt': enc('x'), [NAME]: enc('{"a":1}') });
    const out = readZipEntry(zip, NAME, CAP);
    expect(out.kind).toBe('ok');
    expect(new TextDecoder().decode((out as { bytes: Uint8Array }).bytes)).toBe('{"a":1}');
  });

  it('reads a stored (uncompressed) entry and caps it by its real length', () => {
    const zip = zipSync({ [NAME]: [enc('{"b":2}'), { level: 0 }] });
    expect(readZipEntry(zip, NAME, CAP)).toMatchObject({ kind: 'ok' });
    expect(readZipEntry(zip, NAME, 3)).toEqual({ kind: 'too_large' });
  });

  it('an entry that is not in the archive is missing', () => {
    expect(readZipEntry(zipSync({ 'x.json': enc('{}') }), NAME, CAP)).toEqual({ kind: 'missing' });
  });

  it('a declared size over the cap is refused without inflating', () => {
    expect(readZipEntry(zipSync({ [NAME]: new Uint8Array(CAP + 1) }), NAME, CAP)).toEqual({ kind: 'too_large' });
  });

  // Regression (F-eea1c16d): the old code trusted the declared size, so a forged small size let a
  // deflate bomb expand fully in memory before any check.
  it('a zip bomb with a forged small declared size is stopped by the real output size', () => {
    const bomb = forgeDeclaredSize(zipSync({ [NAME]: new Uint8Array(5 * CAP) }), 7);
    expect(bomb.length).toBeLessThan(64 * 1024);
    expect(readZipEntry(bomb, NAME, CAP)).toEqual({ kind: 'too_large' });
  });

  it('a malformed archive throws instead of returning data', () => {
    expect(() => readZipEntry(enc('not a zip at all, definitely not'), NAME, CAP)).toThrow(/malformed zip/);
  });
});
