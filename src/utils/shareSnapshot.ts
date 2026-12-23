import type { DailyEdition } from '../types/puzzle';
import { GRID_SIZE } from './crossword12x12';

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(b64url: string): Uint8Array {
  const padded = b64url.replace(/-/g, '+').replace(/_/g, '/') +
    '==='.slice((b64url.length + 3) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export async function encodeEditionSnapshot(edition: DailyEdition): Promise<string> {
  const json = JSON.stringify(edition);
  const utf8 = new TextEncoder().encode(json);

  if (typeof CompressionStream !== 'undefined') {
    try {
      const cs = new CompressionStream('gzip');
      const writer = cs.writable.getWriter();
      writer.write(utf8);
      writer.close();
      const compressed = new Uint8Array(await new Response(cs.readable).arrayBuffer());
      return `gz_${bytesToBase64Url(compressed)}`;
    } catch {
      // Fall back to uncompressed UTF-8 base64url
    }
  }

  return `raw_${bytesToBase64Url(utf8)}`;
}

export async function decodeEditionSnapshot(hash: string): Promise<DailyEdition | null> {
  if (!hash || !hash.startsWith('#paket=')) return null;
  const token = hash.slice('#paket='.length).trim();
  if (!token) return null;

  try {
    let jsonStr = '';
    if (token.startsWith('gz_') && typeof DecompressionStream !== 'undefined') {
      const bytes = base64UrlToBytes(token.slice(3));
      const ds = new DecompressionStream('gzip');
      const writer = ds.writable.getWriter();
      writer.write(new Uint8Array(bytes));
      writer.close();
      jsonStr = await new Response(ds.readable).text();
    } else if (token.startsWith('raw_')) {
      const bytes = base64UrlToBytes(token.slice(4));
      jsonStr = new TextDecoder().decode(bytes);
    } else {
      return null;
    }

    const parsed = JSON.parse(jsonStr) as DailyEdition;
    const isValid =
      parsed &&
      Array.isArray(parsed.puzzles) &&
      parsed.puzzles.length >= 1 &&
      parsed.puzzles.every(
        (p) =>
          Array.isArray(p.grid) &&
          p.grid.length === GRID_SIZE &&
          Array.isArray(p.slots)
      );

    if (!isValid) return null;

    return {
      ...parsed,
      puzzles: parsed.puzzles.map((p) => ({
        ...p,
        slots: p.slots.map((s) => ({
          ...s,
          id: `slot_${s.direction}_${s.row}_${s.col}`,
        })),
      })),
    };
  } catch {
    return null;
  }
}

export async function buildShareUrl(edition: DailyEdition): Promise<string> {
  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://uygulamaniz.run.app';
  try {
    const encoded = await encodeEditionSnapshot(edition);
    return `${origin}/#paket=${encoded}`;
  } catch {
    return origin;
  }
}
