import { toBase64 } from './crypto';

export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Sitedeki bir dosyayı base64 olarak indirir (PDF fontları için). */
export async function fetchBase64(path: string): Promise<string> {
  const res = await fetch(`${import.meta.env.BASE_URL}${path}`);
  if (!res.ok) throw new Error(`${path} yüklenemedi (${res.status}).`);
  return toBase64(new Uint8Array(await res.arrayBuffer()));
}
