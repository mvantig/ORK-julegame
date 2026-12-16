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
