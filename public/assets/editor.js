// 본문 편집기 공용 부품 (window.Editor). 연성 글쓰기(story/story-write.html)와 세계관(character.html)이 같이 쓴다.
//  - run / syncToolbar: 도구 줄 동작. 두 화면이 같은 코드를 쓴다.
//  - 그 아래(attachRich)는 세계관 전용: 붙여넣기 정리, 마크다운 바꾸기, 사진. 글쓰기 화면은 부르지 않는다.
(function () {
  function run(cmd) {
    switch (cmd) {
      case 'bold': document.execCommand('bold'); break;
      case 'italic': document.execCommand('italic'); break;
      case 'underline': document.execCommand('underline'); break;
      case 'h2': document.execCommand('formatBlock', false, '<h2>'); break;
      case 'h3': document.execCommand('formatBlock', false, '<h3>'); break;
      case 'quote': document.execCommand('formatBlock', false, '<blockquote>'); break;
      case 'hr': document.execCommand('insertHTML', false, '<hr>'); break;
      case 'list': document.execCommand('insertUnorderedList'); break;
    }
  }

  // 굵게 · 기울임 · 밑줄 버튼의 눌린 표시
  function syncToolbar(buttons) {
    buttons.forEach(btn => {
      const cmd = btn.dataset.cmd;
      if (['bold', 'italic', 'underline'].includes(cmd)) {
        btn.classList.toggle('active', document.queryCommandState(cmd));
      }
    });
  }

  // ── 여기부터 세계관 전용 ──
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  // 작은 마크다운 바꾸기: 제목 · 목록 · 인용 · 구분선 · 굵게 · 기울임만. 빈 줄이 문단을 나누고, 그냥 줄바꿈은 <br>.
  function mdInline(s) {
    return esc(s)
      .replace(/\*\*(?!\s)(.+?)\*\*/g, '<b>$1</b>')
      .replace(/(^|[^*])\*(?![\s*])([^*]*[^\s*])\*(?!\*)/g, '$1<i>$2</i>');
  }
  function mdToHtml(text) {
    const out = [];
    let kind = null;
    let lines = [];
    const flush = () => {
      if (kind === 'p') out.push(`<p>${lines.join('<br>')}</p>`);
      if (kind === 'ul') out.push(`<ul>${lines.map(l => `<li>${l}</li>`).join('')}</ul>`);
      if (kind === 'quote') out.push(`<blockquote>${lines.join('<br>')}</blockquote>`);
      kind = null;
      lines = [];
    };
    const add = (k, line) => { if (kind !== k) { flush(); kind = k; } lines.push(line); };
    for (const line of String(text).replace(/\r\n?/g, '\n').split('\n')) {
      let m;
      if (!line.trim()) flush();
      else if ((m = /^(#{1,3})\s+(.+)$/.exec(line))) { flush(); const t = m[1].length === 3 ? 'h3' : 'h2'; out.push(`<${t}>${mdInline(m[2].trim())}</${t}>`); }
      else if (/^---+\s*$/.test(line)) { flush(); out.push('<hr>'); }
      else if ((m = /^\s*[-*]\s+(.+)$/.exec(line))) add('ul', mdInline(m[1].trim()));
      else if ((m = /^>\s?(.*)$/.exec(line))) add('quote', mdInline(m[1].trim()));
      else add('p', mdInline(line.trim()));
    }
    flush();
    return out.join('');
  }
  const looksLikeMd = (t) => /^(#{1,3}\s+\S|\s*[-*]\s+\S|>\s*\S|---+\s*$)/m.test(t) || /\*\*(?!\s).+?\*\*/.test(t);

  // 다른 데서 복사한 HTML → 구조(문단 · 제목 · 굵게 · 목록 …)만 남긴다. 서버(lib/cleanHtml.js)가 저장할 때 한 번 더 거른다.
  const KEEP = { P: 'p', DIV: 'p', H1: 'h2', H2: 'h2', H3: 'h3', H4: 'h3', H5: 'h3', H6: 'h3', BLOCKQUOTE: 'blockquote', UL: 'ul', OL: 'ol', LI: 'li', FIGURE: 'figure', FIGCAPTION: 'figcaption' };
  const BLOCKS = 'p,h2,h3,blockquote,ul,ol,li,figure,hr';
  const SKIP = new Set(['SCRIPT', 'STYLE', 'TITLE', 'META', 'LINK', 'HEAD', 'TEMPLATE', 'NOSCRIPT', 'IFRAME', 'SVG', 'BUTTON', 'INPUT', 'TEXTAREA', 'SELECT']);
  function cleanNodes(src, dst, isOurImage) {
    for (const n of src.childNodes) {
      if (n.nodeType === 3) {
        const pre = src.nodeType === 1 && /pre/.test(src.style?.whiteSpace || '');
        dst.append(pre ? n.data : n.data.replace(/[ \t\r\n]+/g, ' '));
        continue;
      }
      if (n.nodeType !== 1 || SKIP.has(n.tagName.toUpperCase())) continue;
      const tag = n.tagName;
      if (tag === 'BR' || tag === 'HR') { dst.append(document.createElement(tag)); continue; }
      if (tag === 'IMG') {
        if (!isOurImage(n.src)) continue;
        const img = document.createElement('img');
        img.src = n.src;
        img.alt = n.alt;
        dst.append(img);
        continue;
      }
      let to = dst;
      // 블록을 품은 div는 껍데기일 뿐이라 벗긴다
      const name = tag === 'DIV' && n.querySelector('p,div,h1,h2,h3,h4,h5,h6,blockquote,ul,ol,figure,hr,table') ? null : KEEP[tag];
      if (name) { const el = document.createElement(name); to.append(el); to = el; }
      // 굵게·기울임은 태그와 style 둘 다 본다(구글 문서는 <b style="font-weight:normal">로 전체를 감싼다)
      const w = n.style?.fontWeight;
      const bold = w ? (w === 'bold' || Number(w) >= 600) : (tag === 'B' || tag === 'STRONG');
      const italic = n.style?.fontStyle ? n.style.fontStyle === 'italic' : (tag === 'I' || tag === 'EM');
      const heading = name === 'h2' || name === 'h3';
      for (const [on, t] of [[bold && !heading, 'b'], [italic, 'i'], [tag === 'U', 'u']]) {
        if (on) { const el = document.createElement(t); to.append(el); to = el; }
      }
      cleanNodes(n, to, isOurImage);
      if (/^(TR)$/.test(tag)) dst.append(document.createElement('br'));
      if (/^(TD|TH)$/.test(tag)) dst.append(' ');
    }
  }
  function cleanPastedHtml(html, isOurImage) {
    const doc = new DOMParser().parseFromString(html, 'text/html'); // 스크립트·그림을 불러오지 않는 문서
    const box = doc.createElement('div');
    cleanNodes(doc.body, box, isOurImage);
    box.querySelectorAll('p,h2,h3,blockquote,li,b,i,u').forEach(el => {
      if (!el.textContent.trim() && !el.querySelector('img,br')) el.replaceWith(...(el.textContent ? [' '] : []));
    });
    return box;
  }

  function pastedHtml(data, isOurImage) {
    const html = data.getData('text/html');
    const text = data.getData('text/plain');
    const box = html ? cleanPastedHtml(html, isOurImage) : null;
    const rich = !!box?.querySelector('h2,h3,ul,ol,blockquote,hr,figure');
    const fromCode = [...data.types].includes('vscode-editor-data');
    // 마크다운 글이면 글자 그대로를 바꾼다. 이미 제목·목록이 있는 HTML이면 그쪽이 낫다.
    if (!box || !box.textContent.trim() && !box.querySelector('img') || fromCode || (!rich && looksLikeMd(text))) return mdToHtml(text);
    return box.innerHTML.trim();
  }

  // 편집 칸에 세계관용 동작을 붙인다.
  //   upload(file) → Promise<url>,  isOurImage(url),  onChange(),  onBusy(bool),  onError(err)
  function attachRich(editor, { upload, isOurImage, onChange, onBusy, onError }) {
    document.execCommand('defaultParagraphSeparator', false, 'p');
    let saved = null; // 파일을 고르는 사이 풀리는 커서 자리
    let busy = 0;

    const sel = () => window.getSelection();
    const range = () => { const s = sel(); return s.rangeCount && editor.contains(s.getRangeAt(0).commonAncestorContainer) ? s.getRangeAt(0) : null; };
    const caretIn = (node, atEnd = false) => {
      const r = document.createRange();
      r.selectNodeContents(node);
      r.collapse(!atEnd);
      sel().removeAllRanges();
      sel().addRange(r);
    };
    const closest = (selector) => {
      const r = range();
      const n = r && (r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement);
      const el = n && n.closest(selector);
      return el && editor.contains(el) && el !== editor ? el : null;
    };
    const emptyP = () => { const p = document.createElement('p'); p.append(document.createElement('br')); return p; };

    // 그림마다 설명 칸을 달고, 그림 자체는 통째로 한 덩어리가 되게 한다
    function dressFigure(fig) {
      fig.contentEditable = 'false';
      let cap = fig.querySelector('figcaption');
      if (!cap) { cap = document.createElement('figcaption'); fig.append(cap); }
      cap.contentEditable = 'true';
      cap.dataset.placeholder = '설명 (선택)';
    }
    function setHtml(html) {
      editor.innerHTML = html || '';
      editor.querySelectorAll(':scope > img').forEach(img => { const f = document.createElement('figure'); img.replaceWith(f); f.append(img); });
      editor.querySelectorAll('figure').forEach(dressFigure);
      settle();
    }
    // 맨 위에 태그 없이 놓인 글자를 문단으로 감싼다(목록을 끄면 브라우저가 글자만 남긴다). 커서 자리는 그대로.
    function wrapLoose() {
      const isBlock = (n) => n.nodeType === 1 && n.matches(BLOCKS);
      if (![...editor.childNodes].some(n => !isBlock(n) && (n.nodeType === 1 || n.data?.trim()))) return;
      const r = range();
      const at = r && r.startContainer !== editor && [r.startContainer, r.startOffset];
      let p = null;
      for (const n of [...editor.childNodes]) {
        if (isBlock(n)) { p = null; continue; }
        if (n.nodeType === 1 && n.tagName === 'BR' && p) { n.remove(); p = null; continue; } // 줄 끝
        if (!p) { p = document.createElement('p'); n.before(p); }
        p.append(n);
      }
      if (at && editor.contains(at[0])) sel().collapse(at[0], at[1]);
    }
    // 비었으면 빈 문단 하나, 그림·구분선으로 끝나면 그 뒤에 쓸 자리를 둔다
    function settle() {
      wrapLoose();
      if (!editor.firstElementChild) {
        const had = document.activeElement === editor;
        editor.replaceChildren(emptyP());
        if (had) caretIn(editor.firstElementChild);
      } else if (editor.lastElementChild.matches('figure,hr')) editor.append(emptyP());
      editor.classList.toggle('is-empty', editor.children.length === 1 && editor.firstElementChild.tagName === 'P' && !editor.textContent.trim());
    }
    // 저장할 HTML: 편집용 표시를 모두 뗀다
    function getHtml() {
      const box = editor.cloneNode(true);
      box.querySelectorAll('button').forEach(b => b.remove());
      box.querySelectorAll('figure').forEach(fig => {
        const img = fig.querySelector('img');
        if (!img) return fig.remove();
        const text = fig.querySelector('figcaption')?.textContent.trim() || '';
        const clean = document.createElement('figure');
        const im = document.createElement('img');
        im.src = img.src;
        im.alt = text;
        clean.append(im);
        if (text) { const c = document.createElement('figcaption'); c.textContent = text; clean.append(c); }
        fig.replaceWith(clean);
      });
      const isBlank = (el) => el && el.tagName === 'P' && !el.textContent.trim() && !el.querySelector('img');
      while (isBlank(box.lastElementChild)) box.lastElementChild.remove();
      return box.innerHTML.trim();
    }
    // 브라우저가 목록·붙여넣은 블록을 <p> 안에 넣어 둔 것을 밖으로 꺼낸다(커서 자리는 그대로)
    function unnest() {
      const r = range();
      const at = r && [r.startContainer, r.startOffset];
      let moved = false;
      for (let p; (p = editor.querySelector('p > :is(p,h2,h3,blockquote,ul,ol,figure,hr)')?.parentElement);) {
        moved = true;
        p.replaceWith(...p.childNodes);
      }
      if (moved && at && editor.contains(at[0])) sel().collapse(at[0], at[1]);
    }
    const changed = () => { settle(); onChange(); };

    // ── 그림 고르기 · 지우기 ──
    function pickFigure(fig) {
      editor.querySelectorAll('figure.picked').forEach(f => { if (f !== fig) { f.classList.remove('picked'); f.querySelector('button')?.remove(); } });
      if (!fig || fig.classList.contains('picked')) return;
      fig.classList.add('picked');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = '지우기';
      btn.addEventListener('click', () => dropFigure(fig));
      fig.append(btn);
    }
    function dropFigure(fig) {
      const next = fig.nextElementSibling;
      fig.remove();
      changed();
      editor.focus({ preventScroll: true });
      if (next && editor.contains(next) && !next.matches('figure,hr')) caretIn(next);
    }
    const onDocClick = (ev) => {
      if (!editor.isConnected) { document.removeEventListener('click', onDocClick); document.removeEventListener('keydown', onDocKey); return; }
      const fig = ev.target.closest?.('figure');
      pickFigure(fig && editor.contains(fig) && !ev.target.closest('figcaption') ? fig : null);
    };
    const onDocKey = (ev) => {
      const fig = editor.querySelector('figure.picked');
      if (!fig || !['Delete', 'Backspace'].includes(ev.key) || /^(INPUT|TEXTAREA)$/.test(ev.target.tagName)) return;
      ev.preventDefault();
      dropFigure(fig);
    };
    document.addEventListener('click', onDocClick);
    document.addEventListener('keydown', onDocKey);

    // ── 사진 넣기 ──
    function insertFigure(url) {
      const fig = document.createElement('figure');
      const img = document.createElement('img');
      img.src = url;
      fig.append(img);
      dressFigure(fig);
      const r = saved && editor.contains(saved.startContainer) ? saved : null;
      let block = r && r.startContainer;
      while (block && block !== editor && block.parentNode !== editor) block = block.parentNode;
      if (!block || block === editor) editor.append(fig);
      else {
        block.after(fig);
        if (block.nodeType === 1 && block.tagName === 'P') {
          // 문단 가운데였으면 그 자리에서 나눈다
          const tail = document.createRange();
          tail.setStart(r.startContainer, r.startOffset);
          tail.setEndAfter(block.lastChild || block);
          if (tail.toString().trim()) { const p = document.createElement('p'); p.append(tail.extractContents()); fig.after(p); }
          if (!block.textContent.trim()) block.remove();
        }
      }
      if (!fig.nextElementSibling) fig.after(emptyP());
      const next = fig.nextElementSibling;
      changed();
      editor.focus({ preventScroll: true });
      if (!next.matches('figure,hr')) caretIn(next);
      saved = range()?.cloneRange() || null;
      img.addEventListener('load', () => fig.scrollIntoView({ block: 'nearest' }), { once: true });
    }
    async function addPhotos(files) {
      for (const file of files) {
        busy++;
        onBusy(true);
        try {
          const url = await upload(file);
          if (editor.isConnected && url) insertFigure(url);
        } catch (err) {
          onError(err);
        } finally {
          busy--;
          onBusy(busy > 0);
        }
      }
    }

    editor.addEventListener('input', changed);
    for (const t of ['keyup', 'mouseup', 'blur', 'input']) {
      editor.addEventListener(t, () => { const r = range(); if (r && !closest('figcaption')) saved = r.cloneRange(); });
    }
    editor.addEventListener('keydown', (ev) => {
      const cap = ev.target.closest?.('figcaption');
      if (cap && ev.key === 'Enter') { // 설명은 한 줄. Enter면 다음 문단으로
        ev.preventDefault();
        if (ev.isComposing) return;
        const fig = cap.closest('figure');
        if (!fig.nextElementSibling?.matches('p')) fig.after(emptyP());
        const next = fig.nextElementSibling;
        editor.focus();
        caretIn(next);
      }
    });
    editor.addEventListener('paste', (ev) => {
      ev.preventDefault();
      const data = ev.clipboardData;
      if (ev.target.closest?.('figcaption')) {
        document.execCommand('insertText', false, data.getData('text/plain').replace(/\s+/g, ' '));
        return;
      }
      const files = [...data.files].filter(f => f.type.startsWith('image/'));
      if (files.length && !data.getData('text/plain').trim()) { saved = range()?.cloneRange() || saved; addPhotos(files); return; }
      let html = pastedHtml(data, isOurImage);
      if (!html) return;
      // 한 문단뿐이면 지금 줄 안에 이어 넣는다
      const one = /^<p>((?:(?!<\/?p>)[\s\S])*)<\/p>$/.exec(html);
      if (one) html = one[1];
      document.execCommand('insertHTML', false, html);
      unnest();
      editor.querySelectorAll('figure').forEach(dressFigure);
      changed();
    });
    editor.addEventListener('drop', (ev) => { // 그림 파일을 끌어다 놓으면 올린다(안 막으면 브라우저가 그 파일을 열어 버린다)
      const files = [...(ev.dataTransfer?.files || [])];
      if (!files.length) return;
      ev.preventDefault();
      addPhotos(files.filter(f => f.type.startsWith('image/')));
    });

    return {
      setHtml,
      getHtml,
      addPhotos,
      // 도구 버튼. 같은 제목·인용 버튼을 한 번 더 누르면 보통 문단으로 돌아온다.
      run(cmd) {
        if (!range()) { editor.focus(); if (saved && editor.contains(saved.startContainer)) { sel().removeAllRanges(); sel().addRange(saved); } }
        if (closest('figcaption')) return;
        const block = { h2: 'h2', h3: 'h3', quote: 'blockquote' }[cmd];
        const on = block && closest(block);
        if (on) {
          const inner = on.tagName === 'BLOCKQUOTE' && on.querySelector('p') ? [...on.childNodes] : null;
          const first = document.createElement('p');
          const r = range();
          const at = [r.startContainer, r.startOffset];
          if (inner) on.replaceWith(...inner); else { first.append(...on.childNodes); on.replaceWith(first); }
          if (editor.contains(at[0])) sel().collapse(at[0], at[1]);
        } else if (cmd === 'hr') {
          run(cmd);
          unnest();
          settle();
          // 넣은 구분선 바로 다음 줄에서 이어 쓰게 한다
          const r = range();
          const line = [...editor.querySelectorAll('hr')].reverse().find(h => r && r.comparePoint(h, 0) <= 0);
          if (line && line.nextElementSibling && !line.nextElementSibling.matches('hr,figure')) caretIn(line.nextElementSibling);
        } else {
          run(cmd);
          unnest();
        }
        changed();
      },
    };
  }

  window.Editor = { run, syncToolbar, attachRich, mdToHtml, cleanPastedHtml };
})();
