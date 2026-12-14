import { argon2id } from "hash-wasm";

/**
 * Varış PIN'ini sunucuya göndermeden önce hash'ler. Sözleşme: `pin_hash: "argon2id$..."`.
 * Tuz kullanıcıya özgü ve sabittir (sunucu karşılaştırabilsin diye); PIN asla açık metin gitmez.
 * İstemci normal/duress ayrımı YAPMAZ: iki PIN de aynı fonksiyondan aynı biçimde geçer.
 */
export async function hashPin(pin: string, userSalt: string): Promise<string> {
  const salt = new TextEncoder().encode(`vardim:${userSalt}`.padEnd(16, "#"));
  const hex = await argon2id({
    password: pin,
    salt,
    parallelism: 1,
    iterations: 2,
    memorySize: 8192, // KiB — mobilde ~100 ms
    hashLength: 32,
    outputType: "hex",
  });
  return `argon2id$${hex}`;
}

/** Kamuflaj kilidi gibi yalnızca cihazda kalan sırlar için hızlı SHA-256. */
export async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
