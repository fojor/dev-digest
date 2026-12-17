import { Inflate } from 'fflate';

/**
 * Reads one file out of a ZIP without trusting the sizes the archive declares.
 *
 * A CI artifact is uploaded by a workflow the PR author can influence, so its
 * zip headers are untrusted: a forged "uncompressed size" lets a small deflate
 * stream expand far beyond the cap (zip bomb). The entry is therefore inflated
 * in small compressed chunks and aborted as soon as the REAL output passes
 * `maxBytes`, so memory stays bounded by `maxBytes` plus one chunk's output.
 */
export type ZipEntryRead =
  | { kind: 'ok'; bytes: Uint8Array }
  | { kind: 'missing' }
  | { kind: 'too_large' };

const EOCD_SIG = 0x06054b50;
const CDH_SIG = 0x02014b50;
const LFH_SIG = 0x04034b50;
const METHOD_STORED = 0;
const METHOD_DEFLATE = 8;
/** Deflate expands at most ~1032:1, so one chunk yields at most ~1 MiB before the cap check. */
const INFLATE_CHUNK = 1024;

class TooLarge extends Error {}

export function readZipEntry(zip: Uint8Array, fileName: string, maxBytes: number): ZipEntryRead {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const u16 = (o: number) => view.getUint16(o, true);
  const u32 = (o: number) => view.getUint32(o, true);
  const need = (o: number, len: number) => {
    if (o < 0 || o + len > zip.byteLength) throw new Error('malformed zip: offset out of range');
  };

  // End of central directory: scan back over a comment of at most 64 KiB.
  let eocd = -1;
  for (let o = zip.byteLength - 22; o >= Math.max(0, zip.byteLength - 22 - 0xffff); o--) {
    if (u32(o) === EOCD_SIG) {
      eocd = o;
      break;
    }
  }
  if (eocd < 0) throw new Error('malformed zip: no end of central directory');
  const entries = u16(eocd + 10);
  let p = u32(eocd + 16);

  const wanted = new TextEncoder().encode(fileName);
  for (let i = 0; i < entries; i++) {
    need(p, 46);
    if (u32(p) !== CDH_SIG) throw new Error('malformed zip: bad central directory entry');
    const method = u16(p + 10);
    const compressedSize = u32(p + 20);
    const declaredSize = u32(p + 24);
    const nameLen = u16(p + 28);
    const extraLen = u16(p + 30);
    const commentLen = u16(p + 32);
    const localOffset = u32(p + 42);
    need(p + 46, nameLen);
    const name = zip.subarray(p + 46, p + 46 + nameLen);
    p += 46 + nameLen + extraLen + commentLen;
    if (name.length !== wanted.length || !name.every((b, k) => b === wanted[k])) continue;

    // A declared size over the cap is enough to refuse; a small one proves nothing.
    if (declaredSize > maxBytes) return { kind: 'too_large' };
    need(localOffset, 30);
    if (u32(localOffset) !== LFH_SIG) throw new Error('malformed zip: bad local header');
    const start = localOffset + 30 + u16(localOffset + 26) + u16(localOffset + 28);
    need(start, compressedSize);
    const data = zip.subarray(start, start + compressedSize);

    if (method === METHOD_STORED) {
      return data.length > maxBytes ? { kind: 'too_large' } : { kind: 'ok', bytes: data.slice() };
    }
    if (method !== METHOD_DEFLATE) throw new Error(`unsupported zip compression method ${method}`);
    return inflateCapped(data, maxBytes);
  }
  return { kind: 'missing' };
}

function inflateCapped(data: Uint8Array, maxBytes: number): ZipEntryRead {
  const parts: Uint8Array[] = [];
  let total = 0;
  const inflate = new Inflate((chunk) => {
    total += chunk.length;
    if (total > maxBytes) throw new TooLarge();
    parts.push(chunk);
  });
  try {
    if (data.length === 0) inflate.push(new Uint8Array(0), true);
    for (let o = 0; o < data.length; o += INFLATE_CHUNK) {
      inflate.push(data.subarray(o, o + INFLATE_CHUNK), o + INFLATE_CHUNK >= data.length);
    }
  } catch (err) {
    if (err instanceof TooLarge) return { kind: 'too_large' };
    throw err;
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return { kind: 'ok', bytes: out };
}
