// Tarayıcıda (WebCrypto) şifreleme.
//
// Kullanıcının şifresinden PBKDF2 ile bir anahtar türetilir; bu anahtar kullanıcıya ait
// "grup anahtarlarını" açar, grup anahtarları da GitHub erişim anahtarlarını açar.
// Şifre hiçbir yere kaydedilmez; yanlış şifreyle AES-GCM çözme başarısız olur.

export interface Sealed {
  iv: string;
  ct: string;
}

export const KDF_ITERATIONS = 600_000;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function toBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export function fromBase64(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export const randomBase64 = (length: number) =>
  toBase64(crypto.getRandomValues(new Uint8Array(length)));

/** Şifreden AES-256-GCM anahtarı türetir. */
export async function deriveKey(
  password: string,
  saltB64: string,
  iterations = KDF_ITERATIONS,
): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: fromBase64(saltB64), iterations },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/** base64 ile saklanan 32 baytlık grup anahtarını içe aktarır. */
export function importKey(rawB64: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", fromBase64(rawB64), "AES-GCM", false, [
    "encrypt",
    "decrypt",
  ]);
}

export async function seal(key: CryptoKey, value: unknown): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    encoder.encode(JSON.stringify(value)),
  );
  return { iv: toBase64(iv), ct: toBase64(new Uint8Array(ct)) };
}

/** Çözer; anahtar yanlışsa ya da veri bozuksa hata fırlatır. */
export async function open<T>(key: CryptoKey, sealed: Sealed): Promise<T> {
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: fromBase64(sealed.iv) },
    key,
    fromBase64(sealed.ct),
  );
  return JSON.parse(decoder.decode(plain)) as T;
}

export const normalizeUsername = (username: string) =>
  username.trim().toLowerCase();

/** Kullanıcı adları yayımlanan dosyada açık durmasın diye özetleriyle (SHA-256) saklanır. */
export async function userIdFor(username: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    encoder.encode(`sofor-sira-takip:${normalizeUsername(username)}`),
  );
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
