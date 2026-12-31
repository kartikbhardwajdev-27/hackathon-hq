// Makes the key pair that signs QR passes, and saves it in .env.local.
// Run once for each project: npm run keys
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const FILE = ".env.local";
const current = existsSync(FILE) ? readFileSync(FILE, "utf8") : "";

if (/^PASS_PRIVATE_KEY=.+/m.test(current)) {
  console.log(`${FILE} already has pass keys. New keys would make every existing pass invalid.`);
  process.exit(0);
}

const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
  "sign",
  "verify",
]);
const privateKey = JSON.stringify(await crypto.subtle.exportKey("jwk", pair.privateKey));
const publicKey = JSON.stringify(await crypto.subtle.exportKey("jwk", pair.publicKey));

const others = current
  .split("\n")
  .filter((line) => !/^(PASS_PRIVATE_KEY|NEXT_PUBLIC_PASS_PUBLIC_KEY)=/.test(line))
  .join("\n")
  .trimEnd();
writeFileSync(
  FILE,
  `${others ? `${others}\n\n` : ""}PASS_PRIVATE_KEY='${privateKey}'\nNEXT_PUBLIC_PASS_PUBLIC_KEY='${publicKey}'\n`,
  { mode: 0o600 },
);
console.log(`Pass keys saved in ${FILE}. Add both to Vercel, and keep the private one secret.`);
