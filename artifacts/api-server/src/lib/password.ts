import { scrypt, randomBytes, timingSafeEqual, createHash } from "crypto";

const KEYLEN = 64;
const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 };

function scryptAsync(password: string, salt: string, keylen: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, keylen, SCRYPT_PARAMS, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
}

/**
 * Hash a password using scrypt with a random salt.
 * Format: salt:hash  (both hex-encoded)
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const derivedKey = await scryptAsync(password, salt, KEYLEN);
  return `${salt}:${derivedKey.toString("hex")}`;
}

/**
 * Verify a password against a stored scrypt hash.
 * Also accepts legacy SHA-256 hashes (plain 64-char hex) for migration.
 */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  if (!stored.includes(":")) {
    // Legacy SHA-256 hash (no salt) — accepts for backwards compatibility
    return stored === createHash("sha256").update(password).digest("hex");
  }

  const [salt, storedHash] = stored.split(":");
  try {
    const derivedKey = await scryptAsync(password, salt, KEYLEN);
    const storedBuffer = Buffer.from(storedHash, "hex");
    if (derivedKey.length !== storedBuffer.length) return false;
    return timingSafeEqual(derivedKey, storedBuffer);
  } catch {
    return false;
  }
}
