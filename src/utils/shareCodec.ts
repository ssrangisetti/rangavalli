import type { SharePayloadV1 } from '../types/muggu';
import { sanitizeSharePayload } from './validate';

const MAX_INFLATED_BYTES = 512 * 1024; // 512 KB cap to guard against zip-bomb share payloads

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(b64url: string): Uint8Array {
  const padded = b64url.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64url.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deflateBytes(input: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    const stream = new Blob([input as BlobPart])
      .stream()
      .pipeThrough(new CompressionStream('deflate-raw'));
    const out = await new Response(stream).arrayBuffer();
    return new Uint8Array(out);
  } catch {
    return null;
  }
}

async function inflateBytes(input: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Browser does not support DecompressionStream');
  }
  const stream = new Blob([input as BlobPart])
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw'));
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > MAX_INFLATED_BYTES) {
        await reader.cancel();
        throw new Error('Shared payload exceeds maximum allowed size');
      }
      chunks.push(value);
    }
  }

  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

/**
 * Encodes a SharePayloadV1 into a compact, stateless share token.
 * Prefix `z.` = deflate-raw compressed; `u.` = uncompressed UTF-8 JSON.
 */
export async function encodeSharePayload(payload: SharePayloadV1): Promise<string> {
  const json = JSON.stringify(payload);
  const raw = new TextEncoder().encode(json);
  const compressed = await deflateBytes(raw);
  if (compressed && compressed.length < raw.length) {
    return `z.${bytesToBase64Url(compressed)}`;
  }
  return `u.${bytesToBase64Url(raw)}`;
}

/**
 * Decodes a share token, full URL with `#share=...`, or raw JSON string back into a SharePayloadV1.
 */
export async function decodeShareInput(input: string): Promise<SharePayloadV1> {
  const trimmed = input.trim();
  if (!trimmed) {
    throw new Error('Empty share input');
  }

  // Raw JSON support
  if (trimmed.startsWith('{')) {
    if (trimmed.length > MAX_INFLATED_BYTES) {
      throw new Error('JSON input exceeds maximum allowed size');
    }
    const parsed = JSON.parse(trimmed);
    return sanitizeSharePayload(parsed);
  }

  // Extract token from full URL or hash fragment
  let token = trimmed;
  const hashMatch = trimmed.match(/#share=([A-Za-z0-9._-]+)/);
  if (hashMatch) {
    token = hashMatch[1];
  } else if (trimmed.startsWith('share=')) {
    token = trimmed.slice('share='.length);
  }

  let jsonStr: string;
  if (token.startsWith('z.')) {
    const inflated = await inflateBytes(base64UrlToBytes(token.slice(2)));
    jsonStr = new TextDecoder().decode(inflated);
  } else if (token.startsWith('u.')) {
    const rawBytes = base64UrlToBytes(token.slice(2));
    if (rawBytes.byteLength > MAX_INFLATED_BYTES) {
      throw new Error('Shared payload exceeds maximum allowed size');
    }
    jsonStr = new TextDecoder().decode(rawBytes);
  } else {
    throw new Error('Invalid share code format');
  }

  return sanitizeSharePayload(JSON.parse(jsonStr));
}

export async function buildShareUrl(payload: SharePayloadV1): Promise<{ url: string; code: string }> {
  const code = await encodeSharePayload(payload);
  const baseUrl = window.location.href.split('#')[0];
  return {
    url: `${baseUrl}#share=${code}`,
    code,
  };
}

export function extractShareFromLocation(): string | null {
  const hash = window.location.hash;
  if (hash && hash.startsWith('#share=')) {
    return hash.slice('#share='.length);
  }
  return null;
}

export function clearShareFromLocation(): void {
  if (window.location.hash.startsWith('#share=')) {
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
  }
}
