import { describe, expect, it } from 'vitest';
import { generatePassword, makeLogin, PASSWORD_ALPHABET, transliterate } from './accounts';

describe('accounts', () => {
  it('transliterates Kyrgyz and Russian last names', () => {
    expect(transliterate('Үсөнов')).toBe('usonov');
    expect(transliterate('Жумабаев')).toBe('zhumabaev');
    expect(transliterate('Шайкүлова')).toBe('shaykulova');
    expect(transliterate('Иманкул-уулу')).toBe('imankuluulu');
    expect(transliterate('Ңаа')).toBe('ngaa');
  });

  it('builds a login from the last name and three digits', () => {
    expect(makeLogin('Бакиров', 101)).toBe('bakirov101');
    expect(makeLogin('Бакиров', 7)).toBe('bakirov007');
    expect(makeLogin('---', 555)).toBe('user555');
    expect(makeLogin('Константинопольскийпотомок', 123)).toBe('konstantinopolskiypo123');
  });

  it('generates 10-character passwords without look-alike characters', () => {
    for (let i = 0; i < 200; i++) {
      const p = generatePassword();
      expect(p).toHaveLength(10);
      for (const ch of p) expect(PASSWORD_ALPHABET).toContain(ch);
      expect(p).not.toMatch(/[0O1lIio]/);
    }
  });
});
