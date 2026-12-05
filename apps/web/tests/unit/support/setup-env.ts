/**
 * Unit-test environment. No real secrets: an ephemeral EC P-256 key is generated per run.
 * Values can be overridden from the shell (e.g. TEST_EMAIL_DOMAIN).
 */
import { generateKeyPairSync } from "node:crypto";

if (!process.env.UNIT_TEST_KEY_READY) {
  const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  process.env.INTERNAL_JWT_PRIVATE_KEY = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  process.env.UNIT_TEST_KEY_READY = "1";
}
