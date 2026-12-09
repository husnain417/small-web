import { htmlToText } from './html-text.js';

describe('htmlToText', () => {
  it('returns an empty string for empty or blank input', () => {
    expect(htmlToText('')).toBe('');
    expect(htmlToText(' \n\t ')).toBe('');
  });

  it('strips tags and keeps words in separate blocks apart', () => {
    expect(htmlToText('<h1>Tidepool</h1><p>Low <b>tide</b></p>')).toBe(
      'Tidepool Low tide',
    );
  });

  it('drops script and style content', () => {
    expect(
      htmlToText(
        '<style>p { color: red }</style><p>kept</p><script>alert("gone")</script>',
      ),
    ).toBe('kept');
  });

  it('decodes entities', () => {
    expect(
      htmlToText(
        '<p>salt &amp; pepper &lt;3 caf&eacute; &#169; &quot;x&quot;</p>',
      ),
    ).toBe('salt & pepper <3 café © "x"');
  });

  it('does not decode twice', () => {
    expect(htmlToText('&amp;lt;b&amp;gt;')).toBe('&lt;b&gt;');
  });

  it('collapses whitespace', () => {
    expect(htmlToText('<p>  one\n\n two&nbsp;three </p>')).toBe(
      'one two three',
    );
  });

  it('never returns markup for hostile input', () => {
    const text = htmlToText(
      '<scr<script>ipt>alert(1)</scr</script>ipt><img src=x onerror=alert(1)>ok',
    );
    expect(text).not.toMatch(/<\s*(script|img)/i);
    expect(text).toContain('ok');
  });

  it('keeps a word whole when an inline tag is inside it', () => {
    expect(
      htmlToText(
        '<p><span class="cap">O</span>nce it was un<em>believ</em>able, <a href="a.zz">truly</a>.</p>',
      ),
    ).toBe('Once it was unbelievable, truly.');
  });

  it('separates words at blocks, line breaks, table cells and unknown tags', () => {
    expect(
      htmlToText(
        '<div>one</div><div>two</div>three<br>four<table><tr><td>five</td><td>six</td></tr></table><li>seven</li><custom>eight</custom>nine',
      ),
    ).toBe('one two three four five six seven eight nine');
  });

  it('does not take a block tag for an inline one that starts the same', () => {
    expect(htmlToText('a<article>b</article><section>c</section>')).toBe(
      'a b c',
    );
  });
});
