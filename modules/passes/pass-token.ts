// QR pass: "<participantId>.<signature>".
// Signed on the server with a private key, verified on any scanner with the
// public key, so the gate works without internet.

const ALGORITHM = { name: "ECDSA", namedCurve: "P-256" } as const;
const SIGNING = { name: "ECDSA", hash: "SHA-256" } as const;

function toBase64Url(bytes: ArrayBuffer): string {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text.replaceAll("-", "+").replaceAll("_", "/"));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

export async function signPass(participantId: string, privateKey: JsonWebKey) {
  const key = await crypto.subtle.importKey("jwk", privateKey, ALGORITHM, false, ["sign"]);
  const data = new TextEncoder().encode(participantId);
  return `${participantId}.${toBase64Url(await crypto.subtle.sign(SIGNING, key, data))}`;
}

/** Returns the participant ID, or null if the pass is fake or damaged. */
export async function verifyPass(token: string, publicKey: JsonWebKey) {
  const [participantId, signature, ...rest] = token.split(".");
  if (!participantId || !signature || rest.length > 0) return null;
  try {
    const key = await crypto.subtle.importKey("jwk", publicKey, ALGORITHM, false, ["verify"]);
    const data = new TextEncoder().encode(participantId);
    const valid = await crypto.subtle.verify(SIGNING, key, fromBase64Url(signature), data);
    return valid ? participantId : null;
  } catch {
    return null;
  }
}
