// Letter encryption with the browser's WebCrypto (PBKDF2 → AES-256-GCM).
// Standard, audited primitives only. Post-quantum wrapping (ML-KEM via a
// reviewed library) is planned and NOT enabled in this build.

const enc = new TextEncoder();
const dec = new TextDecoder();

const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer)));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function key(pass: string, salt: Uint8Array) {
  const base = await crypto.subtle.importKey("raw", enc.encode(pass), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: salt as BufferSource, iterations: 310_000, hash: "SHA-256" },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function sealLetter(text: string, pass: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const k = await key(pass, salt);
  const c = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, k, enc.encode(text));
  return { cipher: b64(c), iv: b64(iv), salt: b64(salt) };
}

export async function openLetter(l: { cipher: string; iv: string; salt: string }, pass: string) {
  const k = await key(pass, unb64(l.salt));
  const p = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(l.iv) as BufferSource }, k, unb64(l.cipher) as BufferSource);
  return dec.decode(p);
}
