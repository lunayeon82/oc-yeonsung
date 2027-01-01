/**
 * 세계관 본문 HTML을 허용 목록으로 거른다.
 *
 * 들어온 태그를 고쳐 쓰는 게 아니라 **새로 만들어 낸다**: 허용한 이름의 태그만 속성 없이 다시 쓰고,
 * 글자에서는 < > 를 모두 바꾼다. 그래서 결과에 나오는 태그는 전부 이 파일이 만든 것뿐이다.
 * 속성은 img의 src(우리 R2 주소만) · alt만 남는다.
 */
const r2 = require('./r2');

const INLINE = new Set(['b', 'strong', 'i', 'em', 'u']);
const BLOCK = new Set(['p', 'h2', 'h3', 'blockquote', 'ul', 'ol', 'li', 'figure', 'figcaption']);
// contenteditable이 줄마다 div를 만들 때가 있다. 그냥 버리면 줄이 붙으므로 문단으로 바꾼다.
const RENAME = { div: 'p', h1: 'h2', h4: 'h3', h5: 'h3', h6: 'h3' };
// 안의 글자까지 통째로 버리는 태그
const DROP_WITH_CONTENT = /<(script|style|title|template|textarea|noscript|iframe|svg|math)\b[\s\S]*?(?:<\/\1\s*>|$)/gi;
const TOKEN = /<!--[\s\S]*?(?:-->|$)|<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/g;

const escText = (s) => s.replace(/</g, '&lt;').replace(/>/g, '&gt;');
const decode = (s) => s.replace(/&quot;/gi, '"').replace(/&#0*39;/g, "'").replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&amp;/gi, '&');
const escAttr = (s) => escText(decode(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;'));

function attr(attrs, name) {
  const m = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, 'i').exec(attrs);
  return m ? (m[1] ?? m[2] ?? m[3] ?? '') : '';
}

function cleanHtml(input) {
  const html = String(input || '').replace(/\u0000/g, '').replace(DROP_WITH_CONTENT, '');
  const stack = [];
  let out = '';
  const closeTo = (i) => { while (stack.length > i) out += `</${stack.pop()}>`; };

  let last = 0;
  const text = (s) => { out += escText(s); };
  for (const m of html.matchAll(TOKEN)) {
    text(html.slice(last, m.index));
    last = m.index + m[0].length;
    if (!m[2]) continue; // 주석
    const raw = m[2].toLowerCase();
    const tag = RENAME[raw] || raw;

    if (m[1]) { // 닫는 태그: 열려 있는 것만 닫는다
      const i = stack.lastIndexOf(tag);
      if (i !== -1) closeTo(i);
      continue;
    }
    if (tag === 'br') { out += '<br>'; continue; }
    if (tag === 'img') {
      const src = decode(attr(m[3], 'src')).trim();
      if (r2.isPublicUrl(src)) out += `<img src="${escAttr(src)}" alt="${escAttr(attr(m[3], 'alt'))}">`;
      continue;
    }
    const isBlock = BLOCK.has(tag) || tag === 'hr';
    if (!isBlock && !INLINE.has(tag)) continue; // 모르는 태그는 벗기고 글자만 남긴다
    if (isBlock) { // 문단 안에는 블록이 못 들어간다(브라우저와 같은 규칙)
      const i = stack.lastIndexOf('p');
      if (i !== -1) closeTo(i);
    }
    if (tag === 'hr') { out += '<hr>'; continue; }
    out += `<${tag}>`;
    stack.push(tag);
  }
  text(html.slice(last));
  closeTo(0);

  // 비어 버린 껍데기 정리(안쪽부터)
  let prev;
  do {
    prev = out;
    out = out.replace(/<(p|b|strong|i|em|u|h2|h3|blockquote|ul|ol|li|figure|figcaption)>\s*<\/\1>/g, '');
  } while (out !== prev);
  return out.trim();
}

module.exports = { cleanHtml };
