import {
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
} from 'node:crypto';

const PASSWORD_HASH_BYTES = 64;

function scrypt(
  password: string,
  salt: Buffer,
  keyLength: number,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(password, salt, keyLength, (error, derivedKey) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(derivedKey);
    });
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, PASSWORD_HASH_BYTES);
  return `scrypt$${salt.toString('base64url')}$${hash.toString('base64url')}`;
}

export async function verifyPassword(
  password: string,
  encodedHash: string,
): Promise<boolean> {
  const [algorithm, encodedSalt, encodedExpectedHash, extra] =
    encodedHash.split('$');
  if (
    algorithm !== 'scrypt' ||
    !encodedSalt ||
    !encodedExpectedHash ||
    extra !== undefined
  ) {
    return false;
  }

  const salt = Buffer.from(encodedSalt, 'base64url');
  const expectedHash = Buffer.from(encodedExpectedHash, 'base64url');
  if (salt.length !== 16 || expectedHash.length !== PASSWORD_HASH_BYTES) {
    return false;
  }

  const actualHash = await scrypt(password, salt, PASSWORD_HASH_BYTES);
  return timingSafeEqual(actualHash, expectedHash);
}
