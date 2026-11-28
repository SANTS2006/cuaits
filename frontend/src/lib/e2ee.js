/**
 * End-to-end encryption for the community, using the browser's Web Crypto.
 * Each member has an ECDH P-256 key pair. A shared AES-256 room key encrypts messages and files;
 * it travels only after being encrypted for one member's public key. The private key leaves the device
 * only after it is locked with the member's passcode (PBKDF2 + AES-GCM).
 */
const subtle = () => window.crypto.subtle;
const random = (n) => window.crypto.getRandomValues(new Uint8Array(n));
const utf8 = new TextEncoder();
const text = new TextDecoder();
const toBase64 = (bytes) => { let s = ""; const view = new Uint8Array(bytes); for (let i = 0; i < view.length; i += 0x8000) s += String.fromCharCode(...view.subarray(i, i + 0x8000)); return btoa(s); };
const fromBase64 = (value) => Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
const CURVE = { name: "ECDH", namedCurve: "P-256" };
const PBKDF2_ROUNDS = 310000;

const aes = (raw, usages) => subtle().importKey("raw", raw, "AES-GCM", false, usages);
async function seal(key, bytes, extra) {
  const iv = random(12);
  const data = await subtle().encrypt({ name: "AES-GCM", iv, ...(extra ? { additionalData: utf8.encode(extra) } : {}) }, key, bytes);
  return { iv, data: new Uint8Array(data) };
}
const open = (key, iv, data, extra) => subtle().decrypt({ name: "AES-GCM", iv, ...(extra ? { additionalData: utf8.encode(extra) } : {}) }, key, data);

async function passcodeKey(passcode, salt) {
  const base = await subtle().importKey("raw", utf8.encode(passcode), "PBKDF2", false, ["deriveKey"]);
  return subtle().deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations: PBKDF2_ROUNDS }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
const importPrivate = (jwk) => subtle().importKey("jwk", jwk, CURVE, false, ["deriveKey"]);

/** A new key pair: the public half, a locked backup of the private half, and the private key for use now. */
export async function createIdentity(passcode) {
  const pair = await subtle().generateKey(CURVE, true, ["deriveKey"]);
  const { kty, crv, x, y } = await subtle().exportKey("jwk", pair.publicKey);
  const privateJwk = await subtle().exportKey("jwk", pair.privateKey);
  const salt = random(16);
  const locked = await seal(await passcodeKey(passcode, salt), utf8.encode(JSON.stringify(privateJwk)));
  return {
    publicKey: JSON.stringify({ kty, crv, x, y }),
    backup: { salt: toBase64(salt), iv: toBase64(locked.iv), data: toBase64(locked.data) },
    privateKey: await importPrivate(privateJwk),
  };
}

/** Unlocks the private key; throws when the passcode is wrong. */
export async function unlockIdentity(passcode, backup) {
  const key = await passcodeKey(passcode, fromBase64(backup.salt));
  const bytes = await open(key, fromBase64(backup.iv), fromBase64(backup.data));
  return importPrivate(JSON.parse(text.decode(bytes)));
}

async function sharedKey(privateKey, publicKeyJson) {
  const publicKey = await subtle().importKey("jwk", JSON.parse(publicKeyJson), CURVE, false, []);
  return subtle().deriveKey({ name: "ECDH", public: publicKey }, privateKey, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

export const newRoomKey = () => random(32);

export async function wrapRoomKey(roomKey, myPrivate, myPublic, theirPublic) {
  const sealed = await seal(await sharedKey(myPrivate, theirPublic), roomKey);
  return { iv: toBase64(sealed.iv), data: toBase64(sealed.data), wrapperPublicKey: myPublic };
}

export async function unwrapRoomKey(wrapped, myPrivate) {
  return new Uint8Array(await open(await sharedKey(myPrivate, wrapped.wrapperPublicKey), fromBase64(wrapped.iv), fromBase64(wrapped.data)));
}

/** The sender's ID is bound into the encryption, so a message cannot be passed off as someone else's. */
export async function encryptMessage(roomKey, senderId, payload) {
  const sealed = await seal(await aes(roomKey, ["encrypt"]), utf8.encode(JSON.stringify(payload)), senderId);
  return { iv: toBase64(sealed.iv), ciphertext: toBase64(sealed.data) };
}

export async function decryptMessage(roomKey, message) {
  const bytes = await open(await aes(roomKey, ["decrypt"]), fromBase64(message.iv), fromBase64(message.ciphertext), message.userId);
  return JSON.parse(text.decode(bytes));
}

export async function encryptFile(roomKey, buffer) {
  const sealed = await seal(await aes(roomKey, ["encrypt"]), buffer);
  return new Blob([sealed.iv, sealed.data], { type: "application/octet-stream" });
}

export async function decryptFile(roomKey, buffer, mime) {
  const bytes = new Uint8Array(buffer);
  const plain = await open(await aes(roomKey, ["decrypt"]), bytes.subarray(0, 12), bytes.subarray(12));
  return new Blob([plain], { type: mime });
}
