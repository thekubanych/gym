const TRANSLIT: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'zh', з: 'z', и: 'i',
  й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', ң: 'ng', о: 'o', ө: 'o', п: 'p', р: 'r',
  с: 's', т: 't', у: 'u', ү: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh',
  щ: 'shch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
}; // prettier-ignore

const LOGIN_BASE_MAX = 20;

/** Latin transliteration of a Kyrgyz or Russian name for logins: "Үсөнов" → "usonov". */
export function transliterate(name: string): string {
  let out = '';
  for (const ch of name.toLowerCase()) {
    if (ch in TRANSLIT) out += TRANSLIT[ch];
    else if (/[a-z]/.test(ch)) out += ch;
  }
  return out;
}

/** Login = transliterated last name + three digits, e.g. "usonov417". */
export function makeLogin(lastName: string, digits: number): string {
  const base = transliterate(lastName).slice(0, LOGIN_BASE_MAX) || 'user';
  return `${base}${String(digits).padStart(3, '0').slice(-3)}`;
}

/** Password alphabet without look-alike characters (0/O/o, 1/l/I/i). */
export const PASSWORD_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
export const PASSWORD_LENGTH = 10;

/** Uniform random integer in [0, max) from the platform CSPRNG. */
export function secureRandomInt(max: number): number {
  const limit = Math.floor(0x100000000 / max) * max;
  const buf = new Uint32Array(1);
  for (;;) {
    globalThis.crypto.getRandomValues(buf);
    const n = buf[0]!;
    if (n < limit) return n % max;
  }
}

export function generatePassword(length: number = PASSWORD_LENGTH): string {
  let out = '';
  for (let i = 0; i < length; i++)
    out += PASSWORD_ALPHABET[secureRandomInt(PASSWORD_ALPHABET.length)];
  return out;
}

/** Three random digits 100–999 for a login suffix. */
export function randomLoginDigits(): number {
  return 100 + secureRandomInt(900);
}
