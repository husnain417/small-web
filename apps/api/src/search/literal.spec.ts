import { escapeRegex, literalRegExp } from './literal.js';

describe('escapeRegex', () => {
  it('leaves plain text as it is', () => {
    expect(escapeRegex('Tide pools 42 - café_ærø')).toBe(
      'Tide pools 42 - café_ærø',
    );
    expect(escapeRegex('')).toBe('');
  });

  it('escapes every character that means something in a pattern', () => {
    expect(escapeRegex('\\^$.*+?()[]{}|')).toBe(
      '\\\\\\^\\$\\.\\*\\+\\?\\(\\)\\[\\]\\{\\}\\|',
    );
  });

  it('writes a null byte as an escape', () => {
    expect(escapeRegex('a\0b')).toBe('a\\x00b');
    expect(escapeRegex('\0')).not.toContain('\0');
  });

  it.each([
    '.*',
    '(',
    ')',
    '[',
    ']',
    '{2}',
    '\\',
    '\\d',
    '^$',
    '|',
    '?',
    '+',
    '(a+)+$',
    '(?i)x',
    '(*UCP)',
    '[^a]',
    'a-z',
    '/x/',
    '"quoted" \'single\'',
    'a\0b',
    'tab\tline\nbreak',
    '😀 é ß',
  ])('gives a pattern that matches %j itself and nothing else', (literal) => {
    const pattern = new RegExp(`^${escapeRegex(literal)}$`, 'u');
    expect(pattern.test(literal)).toBe(true);
    expect(pattern.test(`${literal}x`)).toBe(false);
    expect(pattern.test('abc')).toBe(false);
    expect(pattern.test('')).toBe(false);
  });

  it('never lets a wildcard through', () => {
    expect(new RegExp(escapeRegex('.*')).test('anything')).toBe(false);
    expect(new RegExp(escapeRegex('a|b')).test('a')).toBe(false);
    expect(new RegExp(escapeRegex('[abc]')).test('a')).toBe(false);
  });

  it('gives a pattern that runs fast where the raw text would not', () => {
    const started = performance.now();
    const pattern = new RegExp(escapeRegex('(a+)+$'), 'u');
    expect(pattern.test(`${'a'.repeat(40)}!`)).toBe(false);
    expect(performance.now() - started).toBeLessThan(100);
  });
});

describe('literalRegExp', () => {
  it('finds the text in any case', () => {
    expect('Low TIDE'.search(literalRegExp('tide'))).toBe(4);
    expect('ÆRØ'.search(literalRegExp('ærø'))).toBe(0);
    expect('a.b'.search(literalRegExp('A.B'))).toBe(0);
    expect('axb'.search(literalRegExp('a.b'))).toBe(-1);
  });
});
