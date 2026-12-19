// One .erglab file per session: gzip-compressed text, first line the header, then one JSON entry per line.
// Any tool can read it: gunzip, then read line by line (Python: gzip.open + json.loads per line).

import type { Entry, ErgLabHeader } from './types';
import { ERGLAB_FORMAT } from './types';

export function sessionText(header: ErgLabHeader, chunks: string[]): string {
  return [JSON.stringify(header), ...chunks.filter(Boolean)].join('\n') + '\n';
}

export async function gzip(text: string): Promise<Uint8Array> {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function gunzip(bytes: Uint8Array): Promise<string> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).text();
}

export function parseSession(text: string): { header: ErgLabHeader; entries: Entry[] } {
  const lines = text.split('\n').filter((l) => l.trim());
  const header = JSON.parse(lines[0]) as ErgLabHeader;
  if (header.format !== ERGLAB_FORMAT) throw new Error('Not an ErgLab file');
  return { header, entries: lines.slice(1).map((l) => JSON.parse(l) as Entry) };
}

export async function readSessionFile(bytes: Uint8Array): Promise<{ header: ErgLabHeader; entries: Entry[] }> {
  // gzip files start with 1f 8b; a plain text file (unzipped by hand) also works.
  const text = bytes[0] === 0x1f && bytes[1] === 0x8b ? await gunzip(bytes) : new TextDecoder().decode(bytes);
  return parseSession(text);
}

export function sessionFileName(header: Pick<ErgLabHeader, 'startedAt' | 'id'>): string {
  return `erglab-${header.startedAt.slice(0, 16).replace(/[:T]/g, '-')}-${header.id.slice(0, 6)}.erglab`;
}

/**
 * Pack several files into one plain .tar (no compression: the .erglab files are already gzip).
 * Used by "Save all ErgLab games", so a host can send every game of a club night in one file.
 */
export function tarFiles(files: { name: string; bytes: Uint8Array }[]): Uint8Array {
  const enc = new TextEncoder();
  const blocks: Uint8Array[] = [];
  const field = (h: Uint8Array, off: number, len: number, value: string) => h.set(enc.encode(value).slice(0, len), off);
  const octal = (n: number, len: number) => n.toString(8).padStart(len - 1, '0') + '\0';
  const mtime = Math.floor(Date.now() / 1000);
  for (const f of files) {
    const h = new Uint8Array(512);
    field(h, 0, 100, f.name);
    field(h, 100, 8, octal(0o644, 8));
    field(h, 108, 8, octal(0, 8));
    field(h, 116, 8, octal(0, 8));
    field(h, 124, 12, octal(f.bytes.length, 12));
    field(h, 136, 12, octal(mtime, 12));
    field(h, 148, 8, '        ');
    h[156] = 0x30; // '0' = normal file
    field(h, 257, 6, 'ustar\0');
    field(h, 263, 2, '00');
    let sum = 0;
    for (const b of h) sum += b;
    field(h, 148, 8, sum.toString(8).padStart(6, '0') + '\0 ');
    blocks.push(h, f.bytes);
    const pad = (512 - (f.bytes.length % 512)) % 512;
    if (pad) blocks.push(new Uint8Array(pad));
  }
  blocks.push(new Uint8Array(1024)); // end of archive
  const out = new Uint8Array(blocks.reduce((n, b) => n + b.length, 0));
  let o = 0;
  for (const b of blocks) {
    out.set(b, o);
    o += b.length;
  }
  return out;
}
