import { Types } from 'mongoose';
import { ApiError } from '../common/api-error.js';
import { decodeVisitCursor, encodeVisitCursor } from './visit-cursor.js';

describe('visit cursor', () => {
  const cursor = {
    at: new Date('2026-03-14T09:30:00.123Z'),
    id: new Types.ObjectId('5eed00030000000000000007'),
  };

  it('decodes what it encoded', () => {
    const decoded = decodeVisitCursor(encodeVisitCursor(cursor));
    expect(decoded.at).toEqual(cursor.at);
    expect(decoded.id.equals(cursor.id)).toBe(true);
  });

  it('is safe to put in a URL as it is', () => {
    expect(encodeVisitCursor(cursor)).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it.each([
    ['padding appended', `${encodeVisitCursor(cursor)}=`],
    ['punctuation appended', `${encodeVisitCursor(cursor)}!?`],
    ['a space inside', encodeVisitCursor(cursor).replace(/^(.{5})/, '$1 ')],
    ['the standard base64 alphabet', 'MV81ZWVkMDAwMzAwMDAwMDAwMDAwMDAwMDc/'],
    [
      'a time with a leading zero',
      Buffer.from('01_5eed00030000000000000007').toString('base64url'),
    ],
    ['not base64', '!!!'],
    ['empty', ''],
    ['other content', Buffer.from('hello').toString('base64url')],
    ['a bad id', Buffer.from('1773480600123_xyz').toString('base64url')],
    [
      'a time that is not a number',
      Buffer.from('soon_5eed00030000000000000007').toString('base64url'),
    ],
    [
      'trailing content',
      Buffer.from('1_5eed00030000000000000007{"$gt":1}').toString('base64url'),
    ],
  ])('rejects %s with a 400', (_name, value) => {
    expect(() => decodeVisitCursor(value)).toThrow(ApiError);
    try {
      decodeVisitCursor(value);
    } catch (error) {
      expect((error as ApiError).getStatus()).toBe(400);
      expect((error as ApiError).getResponse()).toMatchObject({
        code: 'invalid_cursor',
      });
    }
  });
});
