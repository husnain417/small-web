import { isValidAddress, normalizeAddress } from './address.js';

describe('normalizeAddress', () => {
  it.each([
    ['tidepool.zz', 'tidepool.zz'],
    ['  Tidepool.ZZ \n', 'tidepool.zz'],
    ['http://tidepool.zz', 'tidepool.zz'],
    ['HTTPS://Tidepool.zz/', 'tidepool.zz'],
    ['tidepool.zz///', 'tidepool.zz'],
    ['', ''],
    ['   ', ''],
  ])('%j becomes %j', (input, expected) => {
    expect(normalizeAddress(input)).toBe(expected);
  });

  it('keeps a path so that validation can reject it', () => {
    expect(normalizeAddress('http://tidepool.zz/about')).toBe(
      'tidepool.zz/about',
    );
  });

  it('is idempotent', () => {
    const once = normalizeAddress(' HTTP://Salt-Marsh.zz/ ');
    expect(normalizeAddress(once)).toBe(once);
  });
});

describe('isValidAddress', () => {
  const label63 = 'a'.repeat(63);
  const length253 = `${label63}.${label63}.${label63}.${'a'.repeat(61)}`;

  it.each([
    'tidepool.zz',
    'kitchen-garden.zz',
    'a.b',
    'notes.tidepool.zz',
    '123.zz',
    `${label63}.zz`,
    length253,
  ])('accepts %j', (address) => {
    expect(isValidAddress(address)).toBe(true);
  });

  it.each([
    '',
    ' ',
    'tidepool',
    '.zz',
    'tidepool.',
    'tide..pool.zz',
    '-tidepool.zz',
    'tidepool-.zz',
    'Tidepool.zz',
    'tide pool.zz',
    'tide_pool.zz',
    'tidepool.zz/about',
    'tidepool.zz?q=1',
    'tidepool.zz#top',
    'tidepool.zz:8080',
    'http://tidepool.zz',
    'tidepool.zz\n',
    'tidépool.zz',
    '<script>.zz',
    `${'a'.repeat(64)}.zz`,
    `${length253}a`,
  ])('rejects %j', (address) => {
    expect(isValidAddress(address)).toBe(false);
  });

  it('accepts typical input once it is normalised', () => {
    expect(isValidAddress(normalizeAddress(' HTTP://Tidepool.ZZ/ '))).toBe(
      true,
    );
  });

  it.each([
    ['  HTTP://Tidepool.ZZ// ', 'tidepool.zz'],
    ['tidepool.zz/ /', 'tidepool.zz'],
    ['tidepool.zz/ / \n/', 'tidepool.zz'],
    ['http:// tidepool.zz', 'tidepool.zz'],
    // Two schemes are not guessed at: left as typed, and not valid.
    ['http://http://tidepool.zz', 'http://http://tidepool.zz'],
    ['http://', ''],
    ['///', ''],
  ])(
    'normalises %j to %j, and normalising again changes nothing',
    (input, expected) => {
      expect(normalizeAddress(input)).toBe(expected);
      expect(normalizeAddress(expected)).toBe(expected);
    },
  );

  it('takes time in proportion to the input, not its square', () => {
    const started = performance.now();
    for (const input of [
      `${'/'.repeat(200_000)}x`,
      '/ '.repeat(100_000),
      `${'a'.repeat(100_000)}${' /'.repeat(50_000)}`,
      'http://'.repeat(30_000),
      `${'a://'.repeat(20_000)}${'/ '.repeat(20_000)}`,
    ]) {
      const once = normalizeAddress(input);
      expect(normalizeAddress(once)).toBe(once);
    }
    expect(performance.now() - started).toBeLessThan(1000);
  });

  it('never calls two schemes a valid address', () => {
    expect(isValidAddress(normalizeAddress('http://http://tidepool.zz'))).toBe(
      false,
    );
  });
});
