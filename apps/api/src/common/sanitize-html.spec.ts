import { sanitizeSiteHtml } from './sanitize-html.js';

describe('sanitizeSiteHtml', () => {
  it('returns an empty string for empty input', () => {
    expect(sanitizeSiteHtml('')).toBe('');
  });

  it('keeps ordinary content, inline styles and links as written', () => {
    const html =
      '<h1 style="color:red">Hi</h1><p class="a">Go to <a href="tidepool.zz">the pool</a></p><ul><li>one</li></ul>';
    expect(sanitizeSiteHtml(html)).toBe(html);
  });

  it('keeps style blocks', () => {
    const html = '<style>body { background: #eee; }</style><p>x</p>';
    expect(sanitizeSiteHtml(html)).toBe(html);
  });

  it('keeps http, https and mailto links', () => {
    const html =
      '<a href="https://a.zz/x">a</a><a href="http://a.zz">b</a><a href="mailto:a@b.zz">c</a>';
    expect(sanitizeSiteHtml(html)).toBe(html);
  });

  it('removes scripts and their content', () => {
    expect(sanitizeSiteHtml('<p>a</p><script>alert(1)</script>')).toBe(
      '<p>a</p>',
    );
  });

  it('leaves no script tag from nested or obfuscated scripts', () => {
    for (const html of [
      '<scr<script>ipt>alert(1)</scr</script>ipt>',
      '<SCRIPT SRC=//evil.zz/x.js></SCRIPT>',
      '<script\n>alert(1)</script\n>',
      '<p><script>alert(1)<script>alert(2)</script></script></p>',
      '<svg><script>alert(1)</script></svg>',
      '<style></style><script>alert(1)</script>',
      '<style>p{}</style ><script>alert(1)</script>',
    ]) {
      expect(sanitizeSiteHtml(html)).not.toMatch(/<\s*script/i);
    }
  });

  it.each(['iframe', 'object', 'embed', 'form', 'base', 'meta', 'link'])(
    'removes <%s>',
    (tag) => {
      const out = sanitizeSiteHtml(
        `<p>a</p><${tag} src="x" href="x" action="x">b</${tag}>`,
      );
      expect(out).not.toContain(`<${tag}`);
      expect(out).toContain('<p>a</p>');
    },
  );

  it('removes form controls', () => {
    const out = sanitizeSiteHtml(
      '<input name="a"><button>b</button><select><option>c</option></select><textarea>d</textarea>',
    );
    expect(out).not.toMatch(/<(input|button|select|option|textarea)/);
  });

  it('removes event handler attributes', () => {
    const out = sanitizeSiteHtml(
      '<img src="https://a.zz/x.png" onerror="alert(1)"><p onclick="x()" ONMOUSEOVER=x()>a</p><a href="a.zz" onfocus=x()>b</a>',
    );
    expect(out).not.toMatch(/\son\w+\s*=/i);
    expect(out).toContain('<a href="a.zz">b</a>');
  });

  it('removes javascript: and data: URLs, however they are written', () => {
    for (const href of [
      'javascript:alert(1)',
      'JaVaScRiPt:alert(1)',
      ' javascript:alert(1)',
      'java\tscript:alert(1)',
      'java&#115;cript:alert(1)',
      '&#x6A;avascript:alert(1)',
      'vbscript:x',
      'data:text/html,<script>alert(1)</script>',
    ]) {
      const out = sanitizeSiteHtml(`<a href="${href}">x</a>`);
      expect(out).toBe('<a>x</a>');
    }
  });

  it.each([
    ['img', '<img src="https://a.zz/x.png" alt="x">'],
    [
      'picture',
      '<picture><source srcset="https://a.zz/x.png"><img src="https://a.zz/x.png"></picture>',
    ],
    [
      'video',
      '<video src="https://a.zz/x.mp4" autoplay><track src="https://a.zz/x.vtt"></video>',
    ],
    [
      'audio',
      '<audio src="https://a.zz/x.mp3"><source src="https://a.zz/y.mp3"></audio>',
    ],
  ])('removes %s: it only exists to load a remote file', (_name, html) => {
    expect(sanitizeSiteHtml(`<p>before</p>${html}<p>after</p>`)).toBe(
      '<p>before</p><p>after</p>',
    );
  });

  it('leaves a space for removed media that sat between two words', () => {
    expect(sanitizeSiteHtml('<p>avocet<img src="x.png">stilt</p>')).toBe(
      '<p>avocet stilt</p>',
    );
    expect(sanitizeSiteHtml('one<video src="x">two</video>three')).toBe(
      'one two three',
    );
    // Already apart: nothing is added.
    expect(sanitizeSiteHtml('<p>left <img src="x.png"> right</p>')).toBe(
      '<p>left  right</p>',
    );
  });

  it('gives the same result when sanitised again', () => {
    const once = sanitizeSiteHtml(
      'a<img src="x">b<style>p{}</style>c<svg>d</svg>e',
    );
    expect(sanitizeSiteHtml(once)).toBe(once);
  });

  it('handles a long run of unclosed media tags quickly', () => {
    const started = performance.now();
    sanitizeSiteHtml('x<img '.repeat(30_000));
    expect(performance.now() - started).toBeLessThan(2000);
  });

  it('keeps table spans on cells, and nowhere else', () => {
    const table =
      '<table><tr><th colspan="2">a</th></tr><tr><td rowspan="3">b</td></tr></table>';
    expect(sanitizeSiteHtml(table)).toBe(table);
    expect(sanitizeSiteHtml('<p colspan="2">x</p>')).toBe('<p>x</p>');
  });

  it('keeps details and summary, without their handlers', () => {
    expect(
      sanitizeSiteHtml(
        '<details ontoggle="x()"><summary>More</summary>Hidden</details>',
      ),
    ).toBe('<details><summary>More</summary>Hidden</details>');
  });

  it('escapes stray angle brackets and keeps entities encoded', () => {
    const out = sanitizeSiteHtml(
      '<p>1 < 2 &lt;script&gt;alert(1)&lt;/script&gt;</p>',
    );
    expect(out).not.toMatch(/<\s*script/i);
    expect(out).toContain('&lt;script&gt;');
  });
});
