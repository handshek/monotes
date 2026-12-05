// Prints fresh Convex Auth signing keys as two lines: the private key
// (newlines as spaces) and JWKS. The local test backends get throwaway keys
// from it, and scripts/deploy-wizard.sh uses it for production.
import { exportJWK, exportPKCS8, generateKeyPair } from "jose";

const keys = await generateKeyPair("RS256", { extractable: true });
const privateKey = await exportPKCS8(keys.privateKey);
const publicKey = await exportJWK(keys.publicKey);
process.stdout.write(`${privateKey.trimEnd().replace(/\n/g, " ")}\n`);
process.stdout.write(`${JSON.stringify({ keys: [{ use: "sig", ...publicKey }] })}\n`);
