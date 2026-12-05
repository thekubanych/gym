import { PASSWORD_HASH_PARAMS } from '@club/shared';
import argon2 from 'argon2';

export function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, { type: argon2.argon2id, ...PASSWORD_HASH_PARAMS });
}

let dummyHash: Promise<string> | undefined;

/**
 * Verifies a password. Without a user a dummy hash is checked anyway,
 * so the response time does not reveal whether a login exists.
 */
export async function verifyPassword(hash: string | null, password: string): Promise<boolean> {
  if (!hash) {
    dummyHash ??= hashPassword('dummy-password-for-timing');
    await argon2.verify(await dummyHash, password).catch(() => false);
    return false;
  }
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}
