import { readFileSync } from 'node:fs';
import sanitizeHtml from 'sanitize-html';
import { htmlToText } from '../../src/common/html-text.js';
import { sanitizeSiteHtml } from '../../src/common/sanitize-html.js';

const ALLOWED_TAGS = new Set([
  ...sanitizeHtml.defaults.allowedTags,
  'style',
  'details',
  'summary',
]);
const ALLOWED_ATTRIBUTES = new Set([
  'style', 'class', 'id', 'title', 'lang', 'dir',
  'href', 'name', 'rel', 'colspan', 'rowspan',
]);
const MEDIA_TAGS = ['img', 'picture', 'source', 'video', 'audio', 'track'];
const decode = (value: string) =>
  value
    .replaceAll('&quot;', '"')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');

/**
 * What a browser would treat as live markup in sanitised output. A browser
 * ends a `<style>` block at the first `</style` followed by whitespace, `/` or
 * `>`, whatever the sanitiser's own parser believed, so style blocks are cut
 * out by that rule and every remaining tag and attribute is checked.
 */
function outsideStyle(clean: string): string {
  return clean.replace(
    /<style\b[^>]*>[\s\S]*?(?:<\/style[\t\n\f\r />][^>]*>?|$)/gi,
    '',
  );
}

function violations(clean: string): string[] {
  const found: string[] = [];
  const outside = outsideStyle(clean);
  for (const tag of outside.matchAll(/<\/?([a-zA-Z][^\s/>]*)((?:"[^"]*"|[^>"])*)>/g)) {
    const name = tag[1].toLowerCase();
    if (!ALLOWED_TAGS.has(name)) found.push(`tag <${name}>`);
    const attributes = tag[2];
    for (const attribute of attributes.matchAll(/([^\s"=/]+)(?:="([^"]*)")?/g)) {
      const attributeName = attribute[1].toLowerCase();
      const value = decode(attribute[2] ?? '');
      if (!ALLOWED_ATTRIBUTES.has(attributeName)) {
        found.push(`attribute ${attributeName} on <${name}>`);
      }
      if (attributeName === 'href' || attributeName === 'src') {
        // eslint-disable-next-line no-control-regex
        const squeezed = value.replace(/[\u0000- ]+/g, '');
        if (/^(?![a-z][a-z0-9+.-]*:)/i.test(squeezed)) {
          if (/^[/\\]{2}/.test(squeezed)) found.push(`protocol relative ${value}`);
        } else if (!/^(https?|mailto):/i.test(squeezed)) {
          found.push(`scheme in ${value}`);
        }
      }
    }
  }
  // Text outside tags must be escaped: no stray `<` that could open a tag.
  const text = outside.replace(/<\/?[a-zA-Z](?:"[^"]*"|[^>"])*>/g, '');
  if (text.includes('<')) found.push(`raw < in text: ${text.slice(0, 60)}`);
  return found;
}

const X = 'alert(1)';

const HOSTILE: [string, string][] = [
  ['plain script', `<script>${X}</script>`],
  ['script in capitals', `<SCRIPT>${X}</SCRIPT>`],
  ['script in mixed case with attributes', `<ScRiPt type="text/javascript" src="http://evil.example/x.js"></sCrIpT>`],
  ['script split by a nested script', `<scr<script>ipt>${X}</scr</script>ipt>`],
  ['script with a slash separator', `<script/x>${X}</script>`],
  ['script with a null byte in the name', `<scr\u0000ipt>${X}</scr\u0000ipt>`],
  ['unclosed script', `<p>before</p><script>${X}`],
  ['script inside a comment trick', `<!--><script>${X}</script>-->`],
  ['script after a conditional comment', `<!--[if IE]><script>${X}</script><![endif]-->`],
  ['script in CDATA', `<![CDATA[<script>${X}</script>]]>`],
  ['script inside style', `<style><script>${X}</script></style>`],
  ['style closed early, then a script', `<style>p{}</style><script>${X}</script>`],
  ['style closed with a slash', `<style>p{}</style/><img src=x onerror=${X}>`],
  ['style closed with a form feed', `<style>p{}</style\f><img src=x onerror=${X}>`],
  ['style closed with attributes', `<style>p{}</style foo="bar"><img src=x onerror=${X}>`],
  ['style closed in capitals with a tab', `<style>p{}</STYLE\t><svg onload=${X}>`],
  ['style holding an entity encoded closer', `<style>&lt;/style&gt;&lt;img src=x onerror=${X}&gt;</style>`],
  ['svg style holding an entity encoded closer', `<svg><style>&lt;/style&gt;&lt;img src=x onerror=${X}&gt;</style></svg>`],
  ['math style holding an entity encoded script', `<math><style>&lt;/style&gt;&lt;script&gt;${X}&lt;/script&gt;</style></math>`],
  ['svg style with CDATA closer', `<svg><style><![CDATA[</style><img src=x onerror=${X}>]]></style></svg>`],
  ['svg style with an attribute closer', `<svg><style><a title="</style><img src=x onerror=${X}>">`],
  ['numeric entity closer in svg style', `<svg><style>&#60;/style&#62;&#60;iframe src=javascript:${X}&#62;</style>`],
  ['svg in p in style nesting', `<svg><p><style>&lt;/style&gt;&lt;img src=x onerror=${X}&gt;</style>`],
  ['mXSS: math mtext table mglyph style', `<math><mtext><table><mglyph><style><!--</style><img title="--&gt;&lt;img src=1 onerror=${X}&gt;">`],
  ['mXSS: noscript title', `<noscript><p title="</noscript><img src=x onerror=${X}>">`],
  ['mXSS: form in math', `<form><math><mtext></form><form><mglyph><style></math><img src onerror=${X}>`],
  ['mXSS: select and template', `<select><template><style><!--</style><a rel="--></style></template></select><img id=x tabindex=0 onfocus=${X}>">`],
  ['mXSS: textarea title', `<textarea><p title="</textarea><img src=x onerror=${X}>">`],
  ['mXSS: xmp', `<xmp><p title="</xmp><img src=x onerror=${X}>">`],
  ['mXSS: iframe content', `<iframe><p title="</iframe><img src=x onerror=${X}>">`],
  ['mXSS: noembed', `<noembed><p title="</noembed><img src=x onerror=${X}>">`],
  ['mXSS: plaintext', `<p>a</p><plaintext><img src=x onerror=${X}>`],
  ['mXSS: title element', `<title><p title="</title><img src=x onerror=${X}>">`],
  ['svg with onload', `<svg onload=${X}><circle r=1 /></svg>`],
  ['svg script', `<svg><script>${X}</script></svg>`],
  ['svg link with xlink:href', `<svg><a xlink:href="javascript:${X}"><text>x</text></a></svg>`],
  ['svg animate', `<svg><animate onbegin=${X} attributeName=x dur=1s>`],
  ['svg foreignObject', `<svg><foreignObject><iframe src="javascript:${X}"></iframe></foreignObject></svg>`],
  ['svg use', `<svg><use href="data:image/svg+xml,<svg id='x' xmlns='http://www.w3.org/2000/svg'><script>${X}</script></svg>#x"/></svg>`],
  ['math with href', `<math href="javascript:${X}">x</math>`],
  ['img onerror', `<img src=x onerror=${X}>`],
  ['img onerror without spaces', `<img/src=x/onerror=${X}>`],
  ['img handler in capitals', `<IMG SRC=x ONERROR=${X} OnLoad=${X}>`],
  ['img handler with newline before =', `<img src=x onerror\n=${X}>`],
  ['img with a javascript src', `<img src="javascript:${X}">`],
  ['img with a data src', `<img src="data:image/svg+xml;base64,PHN2Zz4=">`],
  ['img with srcset', `<img src="http://a.example/a.png" srcset="javascript:${X} 2x">`],
  ['img with lowsrc and dynsrc', `<img lowsrc="javascript:${X}" dynsrc="javascript:${X}">`],
  ['every common handler on a div', `<div onclick=1 ondblclick=1 onmouseover=1 onmouseenter=1 onfocus=1 onblur=1 onkeydown=1 onpointerdown=1 ontouchstart=1 onanimationstart=1 ontransitionend=1 onscroll=1 onwheel=1 ontoggle=1 onbeforetoggle=1 oncopy=1 onpaste=1 ondrag=1 onauxclick=1 oncontextmenu=1 onscrollend=1 oncontentvisibilityautostatechange=1>x</div>`],
  ['handler on a body tag', `<body onload=${X} onpageshow=${X} onhashchange=${X}>x</body>`],
  ['handler with a quoted name trick', `<p "onclick=${X}">x</p><p a="b"onclick=${X}>y</p>`],
  ['javascript href', `<a href="javascript:${X}">x</a>`],
  ['javascript href in capitals', `<a href="JaVaScRiPt:${X}">x</a>`],
  ['javascript href with leading spaces', `<a href="   javascript:${X}">x</a>`],
  ['javascript href with a tab inside', `<a href="java\tscript:${X}">x</a>`],
  ['javascript href with a newline inside', `<a href="java\nscript:${X}">x</a>`],
  ['javascript href with an entity tab', `<a href="java&#x09;script:${X}">x</a>`],
  ['javascript href with a named entity', `<a href="java&Tab;script&colon;${X}">x</a>`],
  ['javascript href entity encoded', `<a href="&#106;&#97;&#118;&#97;&#115;&#99;&#114;&#105;&#112;&#116;&#58;${X}">x</a>`],
  ['javascript href hex entities without semicolons', `<a href="&#x6A&#x61&#x76&#x61&#x73&#x63&#x72&#x69&#x70&#x74&#x3A${X}">x</a>`],
  ['javascript href with a control character first', `<a href="\u0001javascript:${X}">x</a>`],
  ['javascript href with a comment inside', `<a href="java<!-- -->script:${X}">x</a>`],
  ['vbscript href', `<a href="vbscript:msgbox(1)">x</a>`],
  ['data href', `<a href="data:text/html,<script>${X}</script>">x</a>`],
  ['data href in capitals', `<a href="DATA:text/html;base64,PHNjcmlwdD4=">x</a>`],
  ['blob and file and ftp hrefs', `<a href="blob:http://x/1">a</a><a href="file:///etc/passwd">b</a><a href="ftp://x/">c</a>`],
  ['protocol relative href', `<a href="//evil.example/">x</a>`],
  ['backslash protocol relative href', `<a href="\\\\evil.example/">x</a><a href="/\\evil.example/">y</a>`],
  ['unquoted javascript href', `<a href=javascript:${X}>x</a>`],
  ['link with target and ping', `<a href="http://a.example/" target="_top" ping="http://evil.example/">x</a><a href="b.zz" target=_blank>y</a><a href="c.zz" target="_parent" download>z</a>`],
  ['iframe', `<iframe src="http://evil.example/"></iframe>`],
  ['iframe srcdoc', `<iframe srcdoc="<script>${X}</script>"></iframe>`],
  ['srcdoc on a div', `<div srcdoc="<script>${X}</script>">x</div>`],
  ['object and embed', `<object data="http://evil.example/x.swf"><param name=x value=y></object><embed src="http://evil.example/x.swf">`],
  ['applet frame frameset', `<applet code=x></applet><frameset><frame src="javascript:${X}"></frameset>`],
  ['form with controls', `<form action="http://evil.example/" method=post><input name=a><input type=password><button formaction="javascript:${X}">go</button><select><option>1</option></select><textarea>t</textarea><label>l</label><fieldset><legend>x</legend></fieldset><datalist></datalist><output></output></form>`],
  ['button outside a form with formaction', `<button form=f formaction="javascript:${X}">x</button><input type=image src=x formaction="javascript:${X}">`],
  ['isindex and keygen', `<isindex action="javascript:${X}"><keygen autofocus onfocus=${X}>`],
  ['base', `<base href="http://evil.example/"><a href="page">x</a>`],
  ['base with target', `<base target="_top"><a href="b.zz">x</a>`],
  ['meta refresh', `<meta http-equiv="refresh" content="0;url=http://evil.example/">`],
  ['meta refresh to javascript', `<meta http-equiv="refresh" content="0;url=javascript:${X}">`],
  ['meta csp and charset', `<meta http-equiv="Content-Security-Policy" content="default-src *"><meta charset="utf-7">`],
  ['link stylesheet', `<link rel="stylesheet" href="http://evil.example/x.css">`],
  ['link prefetch and import', `<link rel="prefetch" href="http://evil.example/"><link rel="import" href="http://evil.example/x.html">`],
  ['video audio source track', `<video src=x onerror=${X} autoplay><source src=x onerror=${X}><track src=x></video><audio src=x onerror=${X}></audio>`],
  ['details ontoggle and marquee', `<details open ontoggle=${X}><summary>s</summary></details><marquee onstart=${X}>m</marquee>`],
  ['template and slot', `<template><script>${X}</script></template><slot name=x></slot>`],
  ['custom element and is attribute', `<x-evil onclick=${X}>x</x-evil><p is="x-evil">y</p>`],
  ['dialog and popover', `<dialog open onclose=${X}>x</dialog><div popover id=p>y</div><button popovertarget=p>z</button>`],
  ['contenteditable and autofocus', `<div contenteditable autofocus onfocus=${X} tabindex=0 accesskey=x draggable=true>x</div>`],
  ['html head body wrappers', `<html><head><script>${X}</script><title>t</title></head><body onload=${X}><p>x</p></body></html>`],
  ['doctype and processing instruction', `<!DOCTYPE html><?xml version="1.0"?><?php echo 1 ?><p>x</p>`],
  ['unclosed tag swallowing what follows', `<p>a</p><a href="b.zz" title="`],
  ['unclosed attribute then script', `<div title="x><script>${X}</script>`],
  ['unclosed comment', `<p>a</p><!-- <script>${X}</script>`],
  ['unclosed style', `<style>p{color:red}<script>${X}</script><p>after</p>`],
  ['stray closers', `</div></p></script></style><p>x</p></iframe>`],
  ['angle brackets in text', `1 < 2 and 3 > 2 <notatag <<script>${X}//<</script>`],
  ['half open tag at the end', `<p>x</p><img src=x onerror=${X}`],
  ['backtick attribute', '<img src=`x`onerror=alert(1)>'],
  ['utf-7 style payload', `+ADw-script+AD4-${X}+ADw-/script+AD4-`],
  ['style attribute with javascript url', `<p style="background:url(javascript:${X})">x</p>`],
  ['style attribute breaking out of quotes', `<p style="color:red&quot; onclick=&quot;${X}">x</p>`],
  ['style attribute with a closing tag', `<p style="x:</style><script>${X}</script>">x</p>`],
  ['class and id with markup', `<p class="&quot;><script>${X}</script>" id="&lt;img src=x onerror=${X}&gt;">x</p>`],
  ['long nesting', `${'<div>'.repeat(2000)}<script>${X}</script>${'</div>'.repeat(2000)}`],
];

describe('QA sanitiser: hostile pages', () => {
  it.each(HOSTILE)('leaves nothing live from: %s', (_name, html) => {
    const clean = sanitizeSiteHtml(html);
    expect(violations(clean)).toEqual([]);
    // Outside style blocks no handler or script text survives as markup.
    expect(outsideStyle(clean)).not.toMatch(/<script/i);
    expect(outsideStyle(clean)).not.toMatch(/<[^>]*\starget=/i);
    expect(outsideStyle(clean)).not.toMatch(/<marquee/i);
    for (const tag of MEDIA_TAGS) {
      expect(outsideStyle(clean)).not.toMatch(new RegExp(`<${tag}\\b`, 'i'));
    }
  });

  it.each(HOSTILE)('is stable when sanitised twice: %s', (_name, html) => {
    const once = sanitizeSiteHtml(html);
    expect(sanitizeSiteHtml(once)).toBe(once);
  });

  it.each(HOSTILE)('gives trimmed, single spaced search text for: %s', (_name, html) => {
    const text = htmlToText(sanitizeSiteHtml(html));
    expect(text).toBe(text.trim());
    expect(text).not.toMatch(/\s{2,}/);
  });

  it('gives search text with no tags, attributes or CSS from real markup', () => {
    const text = htmlToText(
      sanitizeSiteHtml(
        '<style>.wombat{color:red}</style><div class="giraffe" id="okapi" title="narwhal"><h1>Title</h1><p style="color:blue">Body <a href="http://zebra.example/quokka">link</a><img src="http://x.example/axolotl.png" alt="ocelot" /></p></div>',
      ),
    );
    expect(text).toBe('Title Body link');
  });

  it('the checker itself flags live markup, so the tests above can fail', () => {
    expect(violations('<p onclick="x()">a</p>')).not.toEqual([]);
    expect(violations('<style>p{}</style/><img src="x" onerror="x()" />')).not.toEqual([]);
    expect(violations('<a href="javascript:x()">a</a>')).not.toEqual([]);
    expect(violations('<a href="//evil.example">a</a>')).not.toEqual([]);
    expect(violations('<iframe></iframe>')).not.toEqual([]);
    expect(violations('<img src="http://a.example/a.png" />')).not.toEqual([]);
    expect(violations('<details ontoggle="x()"><summary>s</summary></details>')).not.toEqual([]);
    expect(violations('<details><summary>s</summary></details>')).toEqual([]);
    expect(violations('a <b')).not.toEqual([]);
    expect(violations('<p class="a" style="color:red">ok <a href="b.zz">b</a></p>')).toEqual([]);
  });
});

describe('QA sanitiser: what authors keep', () => {
  it.each([
    ['headings', '<h1>One</h1><h2>Two</h2><h3>Three</h3><h4>Four</h4><h5>Five</h5><h6>Six</h6>'],
    ['paragraphs and inline text', '<p>A <b>b</b> <strong>s</strong> <i>i</i> <em>e</em> <u>u</u> <s>s</s> <small>sm</small> <sub>1</sub> <sup>2</sup> <mark>m</mark> <code>c</code> <kbd>k</kbd> <abbr title="x">a</abbr></p>'],
    ['lists', '<ul><li>one</li><li>two<ol><li>nested</li></ol></li></ul><dl><dt>t</dt><dd>d</dd></dl>'],
    ['a table', '<table><caption>c</caption><thead><tr><th>h</th></tr></thead><tbody><tr><td>d</td></tr></tbody><tfoot><tr><td>f</td></tr></tfoot></table>'],
    ['quotes, pre and rules', '<blockquote>q</blockquote><pre>  spaced\n  lines</pre><hr /><p>a<br />b</p>'],
    ['sections', '<header>h</header><nav>n</nav><main><article><section>s</section><aside>a</aside></article></main><footer>f</footer>'],
    ['class, id, lang, dir and title', '<div class="page wide" id="top" lang="en" dir="ltr" title="A page">x</div>'],
    ['an inline style', '<p style="color:red;font-size:2em">x</p>'],
    ['a bare address link', '<a href="tidepool.zz">Tidepool</a>'],
    ['a link to nowhere', '<a href="never-existed.zz">Nowhere</a>'],
    ['http, https and mailto links', '<a href="http://a.example/x?y=1&amp;z=2#f">a</a><a href="https://b.example/">b</a><a href="mailto:c@d.example">c</a>'],
    ['an anchor name and rel', '<a name="top" rel="author" href="mara.zz">m</a>'],
    ['table cells that span', '<table><tr><th colspan="2">h</th></tr><tr><td rowspan="2">a</td><td>b</td></tr><tr><td>c</td></tr></table>'],
    ['details and summary', '<details><summary>More</summary><p>Hidden until opened.</p></details>'],
    ['entities', '<p>&amp; &lt; &gt; "x" é 海 🌊</p>'],
  ])('keeps %s exactly as written', (_name, html) => {
    expect(sanitizeSiteHtml(html)).toBe(html);
  });

  it('keeps a style block exactly, selectors with > and quotes included', () => {
    const html =
      '<style>body { margin: 0; font-family: "Gill Sans", serif }\n.page > p:first-child::first-letter { font-size: 3em }\n@media (max-width: 600px) { .page { padding: 1em } }\na[href^="http"]::after { content: " \\2197" }</style><div class="page"><p>Once</p></div>';
    expect(sanitizeSiteHtml(html)).toBe(html);
  });

  it('keeps the declarations of an inline style that uses quotes and spaces', () => {
    const clean = sanitizeSiteHtml(
      `<p style="font-family: 'Gill Sans', serif; color: #333; margin: 0 auto">x</p>`,
    );
    expect(clean).toContain('font-family');
    expect(clean).toContain('Gill Sans');
    expect(clean).toContain('color:#333');
    expect(clean).toContain('margin:0 auto');
  });

  it('keeps the text of removed wrappers and unknown tags', () => {
    expect(
      sanitizeSiteHtml('<html><body><center><font color="red">Hello</font> <blink>there</blink></center></body></html>'),
    ).toBe('Hello there');
  });
});

describe('QA sanitiser: what the backend knowingly lets through', () => {
  const decisions = readFileSync(
    new URL('../../../../docs/decisions.md', import.meta.url),
    'utf8',
  );

  it('does not filter CSS in style blocks: @import, remote url() and expression() pass, as decisions.md says', () => {
    const html =
      '<style>@import url(http://evil.example/a.css); body{background:url(//evil.example/b.png)} p{width:expression(alert(1))} @font-face{font-family:x;src:url(http://evil.example/f.woff)}</style><p>x</p>';
    expect(sanitizeSiteHtml(html)).toBe(html);
    expect(decisions).toMatch(/CSS is not parsed or filtered/);
    expect(decisions).toMatch(/remote image or font/);
    expect(decisions).toMatch(/position: fixed/);
    expect(decisions).toMatch(/content security policy/i);
  });

  it('does not filter CSS in style attributes either: remote url() and fixed overlays pass', () => {
    const html =
      '<div style="position:fixed;top:0;left:0;width:100vw;height:100vh;z-index:99999;background:url(http://evil.example/track.png)">overlay</div>';
    expect(sanitizeSiteHtml(html)).toBe(html);
  });

  it('keeps links to the real internet as written', () => {
    const html = '<a href="https://evil.example/phish">Log in again</a>';
    expect(sanitizeSiteHtml(html)).toBe(html);
  });

  it('drops an entire inline style that cannot be parsed', () => {
    expect(sanitizeSiteHtml('<p style="}{ broken">x</p>')).toBe('<p>x</p>');
  });
});

describe('QA sanitiser: owner decisions after the first report', () => {
  it.each([
    ['an image', '<img src="https://a.example/a.png" alt="A" width="10" height="20" />'],
    ['a remote tracking pixel', '<img src="http://evil.example/pixel.gif?who=reader">'],
    ['an image with handlers', '<img src=x onerror=alert(1) onload=alert(1)>'],
    ['an image in capitals', '<IMG SRC="http://evil.example/a.png">'],
    ['a picture with sources', '<picture><source srcset="http://evil.example/a.webp 2x" media="(min-width: 1px)"><img src="http://evil.example/a.png"></picture>'],
    ['a video with sources and tracks', '<video src="http://evil.example/v.mp4" poster="http://evil.example/p.png" autoplay controls><source src="http://evil.example/v.webm"><track src="http://evil.example/t.vtt"></video>'],
    ['an audio player', '<audio src="http://evil.example/a.mp3" autoplay></audio>'],
    ['a stray source and track', '<source src="http://evil.example/x"><track src="http://evil.example/y">'],
    ['an image input and svg image', '<input type="image" src="http://evil.example/i.png"><svg><image href="http://evil.example/s.png" xlink:href="http://evil.example/t.png"/></svg>'],
    ['legacy carriers', '<body background="http://evil.example/b.png"><table background="http://evil.example/t.png"><tr><td background="http://evil.example/c.png">x</td></tr></table><bgsound src="http://evil.example/s.wav"><embed src="http://evil.example/e"><object data="http://evil.example/o"></object>'],
  ])('removes %s entirely and keeps the content around it intact', (_name, media) => {
    const clean = sanitizeSiteHtml(`<h1>Before</h1><p>One ${media} two</p><p>After</p>`);
    expect(violations(clean)).toEqual([]);
    expect(clean).not.toContain('evil.example');
    expect(clean).not.toMatch(/<(img|picture|source|video|audio|track|image|input|embed|object|bgsound)\b/i);
    expect(clean).not.toMatch(/\s(src|srcset|poster|background|data|alt|onerror|onload)=/i);
    expect(clean.startsWith('<h1>Before</h1><p>One ')).toBe(true);
    expect(clean.endsWith(' two</p><p>After</p>')).toBe(true);
    expect(htmlToText(clean)).toMatch(/^Before One .*two After$/);
  });

  it('removes an image exactly, leaving the text on both sides', () => {
    expect(sanitizeSiteHtml('<p>left <img src="http://evil.example/a.png" alt="ocelot"> right</p>')).toBe('<p>left  right</p>');
    expect(htmlToText(sanitizeSiteHtml('<p>left <img src="x" alt="ocelot"> right</p>'))).toBe('left right');
  });

  it('keeps the fallback text of a removed video, as readable words', () => {
    const clean = sanitizeSiteHtml('<p>Watch:</p><video src="x">Your browser cannot play this.</video><p>Next</p>');
    expect(clean).toBe('<p>Watch:</p>Your browser cannot play this.<p>Next</p>');
    expect(htmlToText(clean)).toBe('Watch: Your browser cannot play this. Next');
  });

  it('keeps colspan and rowspan on td and th only, as inert quoted values', () => {
    expect(sanitizeSiteHtml('<table><tr><td colspan="2" rowspan="3" onclick="x()" background="http://evil.example/">x</td></tr></table>')).toBe(
      '<table><tr><td colspan="2" rowspan="3">x</td></tr></table>',
    );
    expect(sanitizeSiteHtml('<div colspan="2"><p rowspan="2">x</p></div>')).toBe('<div><p>x</p></div>');
    const hostile = sanitizeSiteHtml('<table><tr><td colspan="2&quot; onclick=&quot;alert(1)" rowspan="javascript:alert(1)">x</td></tr></table>');
    expect(violations(hostile)).toEqual([]);
  });

  it('keeps details and summary and removes ontoggle and every other handler on them, and still drops marquee', () => {
    const clean = sanitizeSiteHtml(
      '<details open ontoggle="alert(1)" onbeforetoggle="alert(1)" onclick="alert(1)" name="x"><summary onclick="alert(1)" onfocus="alert(1)" tabindex="0" style="color:red">More</summary><p>Body</p></details><marquee onstart="alert(1)" onfinish="alert(1)">scrolling</marquee>',
    );
    expect(clean).toBe('<details><summary style="color:red">More</summary><p>Body</p></details>scrolling');
    expect(violations(clean)).toEqual([]);
  });

  it('gives search text for details: the summary and the body as separate words', () => {
    expect(htmlToText('<details><summary>More</summary>Body</details>after')).toBe('More Body after');
  });
});

describe('QA text extraction after the inline tag fix (D1)', () => {
  it.each([
    ['paragraphs', '<p>one</p><p>two</p>', 'one two'],
    ['headings and text', '<h1>one</h1>two', 'one two'],
    ['list items', '<ul><li>one</li><li>two</li></ul>', 'one two'],
    ['definition lists', '<dl><dt>one</dt><dd>two</dd></dl>', 'one two'],
    ['table cells', '<table><tr><td>one</td><td>two</td></tr><tr><th>three</th></tr></table>', 'one two three'],
    ['a line break', 'one<br>two<br />three', 'one two three'],
    ['a rule', 'one<hr>two', 'one two'],
    ['divs', '<div>one</div><div>two</div>', 'one two'],
    ['a blockquote inside text', 'one<blockquote>two</blockquote>three', 'one two three'],
    ['pre and code blocks', '<pre>one</pre><pre>two</pre>', 'one two'],
    ['sections', '<section>one</section><article>two</article><aside>three</aside>', 'one two three'],
    ['details', '<details><summary>one</summary>two</details>', 'one two'],
    ['a figure caption', '<figure>one<figcaption>two</figcaption></figure>', 'one two'],
    ['a block after inline', '<b>one</b><p>two</p>', 'one two'],
    ['inline after a block', '<p>one</p><b>two</b>', 'one two'],
    ['a style block between words', 'one<style>p{}</style>two', 'one two'],
    ['a comment between blocks', '<p>one</p><!-- c --><p>two</p>', 'one two'],
    ['block tags that share a prefix with inline ones', '<br>s<section>b</section><blockquote>a</blockquote><article>i</article><summary>u</summary>', 's b a i u'],
  ])('keeps words apart across %s', (_name, html, text) => {
    expect(htmlToText(sanitizeSiteHtml(html))).toBe(text);
  });

  it.each([
    ['a drop cap', '<span class="cap">O</span>nce', 'Once'],
    ['emphasis inside a word', 'un<em>believ</em>able', 'unbelievable'],
    ['nested inline tags', 'in<b><i>cred</i></b>ible', 'incredible'],
    ['a link inside a word', 'tide<a href="pool.zz">pool</a>s', 'tidepools'],
    ['superscript', 'E=mc<sup>2</sup>', 'E=mc2'],
    ['inline tags in capitals', 'UN<EM>BELIEV</EM>ABLE', 'UNBELIEVABLE'],
  ])('keeps a word whole across %s', (_name, html, text) => {
    expect(htmlToText(sanitizeSiteHtml(html))).toBe(text);
  });

  it('keeps spaces the author wrote around inline tags', () => {
    expect(htmlToText('<b>one</b> <i>two</i> three <a href="x.zz">four</a>')).toBe('one two three four');
  });

  it('joins adjacent inline elements written with no space between them, as a browser shows them', () => {
    expect(htmlToText('<a href="a.zz">Home</a><a href="b.zz">About</a>')).toBe('HomeAbout');
    expect(htmlToText('<span>one</span><span>two</span>')).toBe('onetwo');
  });
});
