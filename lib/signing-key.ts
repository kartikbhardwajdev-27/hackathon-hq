import { importPrivateKey } from "@/modules/attendance/pass-token";

let key: Promise<CryptoKey> | undefined;

/** The private key that signs QR passes. Only API routes may use this. */
export function signingKey(): Promise<CryptoKey> {
  key ??= (async () => {
    const jwk = process.env.PASS_PRIVATE_KEY;
    if (!jwk) throw new Error("PASS_PRIVATE_KEY is not set. Run: npm run keys");
    return importPrivateKey(JSON.parse(jwk));
  })();
  key.catch(() => {
    key = undefined;
  });
  return key;
}
