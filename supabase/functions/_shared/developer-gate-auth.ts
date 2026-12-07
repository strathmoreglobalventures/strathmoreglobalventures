const TOKEN_TTL_MS = 10 * 60 * 1000;
const encoder = new TextEncoder();

const toBase64Url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");

const fromBase64Url = (value: string) => {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
  const binary = atob(padded);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
};

const getSigningKey = (secret: string) =>
  crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );

export const createDeveloperAccessToken = async (secret: string) => {
  const expiresAt = Date.now() + TOKEN_TTL_MS;
  const key = await getSigningKey(secret);
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(`developer-gate:${expiresAt}`),
  );

  return `${expiresAt}.${toBase64Url(new Uint8Array(signature))}`;
};

export const verifyDeveloperAccessToken = async (secret: string, token: string) => {
  if (secret.length < 16 || token.length > 256) return false;

  const match = /^(\d{13})\.([A-Za-z0-9_-]+)$/.exec(token);
  if (!match) return false;

  const expiresAt = Number(match[1]);
  const now = Date.now();
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= now || expiresAt > now + TOKEN_TTL_MS + 5000) {
    return false;
  }

  try {
    const key = await getSigningKey(secret);
    return await crypto.subtle.verify(
      "HMAC",
      key,
      fromBase64Url(match[2]),
      encoder.encode(`developer-gate:${expiresAt}`),
    );
  } catch {
    return false;
  }
};