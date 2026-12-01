// ノート本文のエディタ。
// - 書いたその場で見た目になる (Markdown とプレビューを分けない)
// - Markdown の書き方にも反応する: 行頭の「# 」「- 」「1. 」「> 」「[ ] 」、行の「```」「---」+ Enter、
//   文中の **太字** *斜体* ~~取り消し線~~ `コード`。貼り付けた Markdown も見た目にして入れる
// - 上の書式ツールバー (ボタン1つで見出し・太字・表・チェックリスト・色など)
// 見た目は HTML (note.html) で持ち、同じ内容を Markdown (note.body) にもする (AI・検索・用語用)。

const ZW = '​'; // 太字などの直後で書式を抜けるための、見えない文字 (保存時に消す)
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const icon = (id) => `<svg class="i" aria-hidden="true"><use href="#${id}"/></svg>`;

// =========================================================
// Markdown → HTML
// =========================================================
function renderInline(s) {
  return esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/~~(.+?)~~/g, '<s>$1</s>')
    .replace(/(^|[^*])\*([^*\s][^*]*?)\*(?!\*)/g, '$1<em>$2</em>');
}
const cells = (line) => line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());

export function renderMarkdown(src) {
  const out = [];
  let list = null, para = [], code = null, table = null;
  const flushPara = () => { if (para.length) { out.push(`<p>${para.join('<br>')}</p>`); para = []; } };
  const closeList = () => { if (list) { out.push(`</${list.tag}>`); list = null; } };
  const closeTable = () => {
    if (!table) return;
    const [head, ...rows] = table;
    out.push(`<table><tbody><tr>${head.map((c) => `<th>${renderInline(c)}</th>`).join('')}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${renderInline(c) || '<br>'}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
    table = null;
  };
  const closeAll = () => { flushPara(); closeList(); closeTable(); };
  for (const line of String(src || '').split('\n')) {
    if (code) {
      if (line.startsWith('```')) { out.push(`<pre><code>${esc(code.join('\n')) || '<br>'}</code></pre>`); code = null; } else code.push(line);
      continue;
    }
    let m;
    if (line.startsWith('```')) { closeAll(); code = []; }
    else if (/^\s*\|.*\|\s*$/.test(line)) {
      flushPara(); closeList();
      if (/^\s*\|[\s:|-]+\|\s*$/.test(line)) continue; // | --- | --- | の行
      (table ??= []).push(cells(line));
    }
    else if ((m = line.match(/^(#{1,4})\s+(.*)$/))) { closeAll(); out.push(`<h${m[1].length}>${renderInline(m[2])}</h${m[1].length}>`); }
    else if (/^\s*(?:-{3,}|\*{3,})\s*$/.test(line)) { closeAll(); out.push('<hr>'); }
    else if ((m = line.match(/^\s*(?:[-*+]|(\d+)\.)\s+(?:\[( |x|X)\]\s+)?(.*)$/))) {
      flushPara(); closeTable();
      const tag = m[1] ? 'ol' : 'ul';
      const check = m[2] !== undefined;
      if (!list || list.tag !== tag || list.check !== check) { closeList(); out.push(`<${tag}${check ? ' class="checklist"' : ''}>`); list = { tag, check }; }
      out.push(`<li${m[2] && m[2] !== ' ' ? ' class="done"' : ''}>${renderInline(m[3]) || '<br>'}</li>`);
    }
    else if ((m = line.match(/^>\s?(.*)$/))) { closeAll(); out.push(`<blockquote>${renderInline(m[1]) || '<br>'}</blockquote>`); }
    else if (!line.trim()) closeAll();
    else { closeList(); closeTable(); para.push(renderInline(line)); }
  }
  if (code) out.push(`<pre><code>${esc(code.join('\n')) || '<br>'}</code></pre>`);
  closeAll();
  return out.join('');
}

// =========================================================
// HTML → Markdown (AI・検索・用語の読み取り用)
// =========================================================
function inlineMd(node) {
  let s = '';
  node.childNodes.forEach((c) => {
    if (c.nodeType === 3) { s += c.nodeValue.replaceAll(ZW, '').replace(/ /g, ' '); return; }
    if (c.nodeType !== 1) return;
    const t = c.tagName;
    const wrap = (mark) => { const inner = inlineMd(c); s += inner.trim() ? `${mark}${inner}${mark}` : inner; };
    if (t === 'BR') s += '\n';
    else if (t === 'IMG') s += '';
    else if (t === 'CODE') s += '`' + c.textContent.replaceAll(ZW, '') + '`';
    else if (t === 'B' || t === 'STRONG' || (t === 'SPAN' && /bold|[6-9]00/.test(c.style.fontWeight))) wrap('**');
    else if (t === 'I' || t === 'EM') wrap('*');
    else if (t === 'S' || t === 'STRIKE' || t === 'DEL') wrap('~~');
    else s += inlineMd(c);
  });
  return s.replace(/\*\*\*\*/g, '');
}
function listMd(list, depth, out) {
  const check = list.classList.contains('checklist');
  let n = 0;
  for (const li of list.children) {
    if (li.tagName === 'UL' || li.tagName === 'OL') { listMd(li, depth + 1, out); continue; }
    if (li.tagName !== 'LI') continue;
    n++;
    const clone = li.cloneNode(true);
    clone.querySelectorAll(':scope > ul, :scope > ol').forEach((x) => x.remove());
    const mark = list.tagName === 'OL' ? `${n}.` : '-';
    const box = check ? (li.classList.contains('done') ? '[x] ' : '[ ] ') : '';
    out.push(`${'  '.repeat(depth)}${mark} ${box}${inlineMd(clone).trim().replace(/\n/g, ' ')}`);
    li.querySelectorAll(':scope > ul, :scope > ol').forEach((sub) => listMd(sub, depth + 1, out));
  }
}
// コードブロックの文字 (改行は <br> のことも \n のこともある)
function preText(pre) {
  const clone = pre.cloneNode(true);
  clone.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
  return clone.textContent.replaceAll(ZW, '').replace(/\n+$/, '');
}
function blockMd(el, out) {
  for (const c of el.childNodes) {
    if (c.nodeType === 3) { const t = c.nodeValue.replaceAll(ZW, '').trim(); if (t) out.push(t); continue; }
    if (c.nodeType !== 1) continue;
    const t = c.tagName;
    if (/^H[1-6]$/.test(t)) out.push('', '#'.repeat(Math.min(4, +t[1])) + ' ' + inlineMd(c).trim());
    else if (t === 'UL' || t === 'OL') listMd(c, 0, out);
    else if (t === 'BLOCKQUOTE' || c.classList.contains('callout')) inlineMd(c).trim().split('\n').forEach((l) => out.push('> ' + l));
    else if (t === 'PRE') out.push('```', preText(c), '```');
    else if (t === 'HR') out.push('---');
    else if (t === 'TABLE') {
      [...c.querySelectorAll('tr')].forEach((tr, i) => {
        out.push(`| ${[...tr.cells].map((td) => td.textContent.replaceAll(ZW, '').trim().replace(/\|/g, '/')).join(' | ')} |`);
        if (i === 0) out.push(`|${' --- |'.repeat(tr.cells.length)}`);
      });
    }
    else if (c.querySelector('h1,h2,h3,h4,h5,h6,ul,ol,table,blockquote,pre,p,div,hr')) blockMd(c, out);
    else { const s = inlineMd(c).trim(); if (s) out.push(s); }
  }
}
export function markdownOf(root) {
  const out = [];
  blockMd(root, out);
  return out.join('\n').replace(/^\n+/, '').replace(/\n{3,}/g, '\n\n');
}

// =========================================================
// エディタ本体
// =========================================================
const FORE = [['黒', '#2a2238'], ['赤', '#d6404b'], ['オレンジ', '#e07b1a'], ['緑', '#2f8f4e'], ['青', '#2f6fd6'], ['紫', '#7f6aa6'], ['グレー', '#868e96'], ['水色', '#1098ad'], ['茶', '#8d5a2b']];
const BACK = [['黄', '#fff3a3'], ['緑', '#d9f2d0'], ['青', '#d6e8ff'], ['ピンク', '#ffdeeb'], ['紫', '#e7dcf7'], ['オレンジ', '#ffe6cc'], ['グレー', '#e9ecef'], ['水色', '#c9f3f7']];
const SIZES = [['小', '12px'], ['標準', '15px'], ['大', '19px'], ['特大', '24px']];
const CALLOUTS = [['point', 'ポイント'], ['warn', '注意'], ['memo', 'メモ']];
const COLLAPSE_KEY = 'noteapp.toolbarCollapsed';

const TOOLBAR = `
  <button class="tb" type="button" data-cmd="undo" title="元に戻す (Ctrl+Z)" aria-label="元に戻す">${icon('t-undo')}</button>
  <button class="tb" type="button" data-cmd="redo" title="やり直す (Ctrl+Y)" aria-label="やり直す">${icon('t-redo')}</button>
  <button class="tb" type="button" data-cmd="painter" title="書式のコピー: 押してから、塗りたい文字を選ぶ" aria-label="書式のコピー" aria-pressed="false">${icon('t-brush')}</button>
  <button class="tb" type="button" data-cmd="removeFormat" title="書式をクリア" aria-label="書式をクリア">${icon('t-eraser')}</button>
  <button class="tb hn" type="button" data-block="h2" title="中見出し (行頭に ## と入力でも)" aria-label="中見出し">H<small>2</small></button>
  <button class="tb hn" type="button" data-block="h3" title="小見出し (行頭に ### と入力でも)" aria-label="小見出し">H<small>3</small></button>
  <button class="tb hn" type="button" data-pop="heading" aria-haspopup="menu" title="見出しのレベル" aria-label="見出しのレベル">H<small>n</small>${icon('i-down')}</button>
  <button class="tb" type="button" data-cmd="bold" title="太字 (Ctrl+B / **文字**) — 用語は太字に" aria-label="太字" aria-pressed="false"><b class="glyph">B</b></button>
  <button class="tb" type="button" data-cmd="italic" title="斜体 (Ctrl+I / *文字*)" aria-label="斜体" aria-pressed="false"><i class="glyph serif-i">I</i></button>
  <button class="tb" type="button" data-cmd="strikeThrough" title="取り消し線 (~~文字~~)" aria-label="取り消し線" aria-pressed="false"><s class="glyph">S</s></button>
  <button class="tb" type="button" data-cmd="underline" title="下線 (Ctrl+U)" aria-label="下線" aria-pressed="false"><u class="glyph">U</u></button>
  <button class="tb" type="button" data-cmd="marker" title="蛍光ペン (黄)" aria-label="蛍光ペン">${icon('t-marker')}</button>
  <span class="tb-more">
    <button class="tb" type="button" data-pop="block" aria-haspopup="menu" title="ブロック (コード・引用・区切り線)" aria-label="ブロック">${icon('t-cube')}${icon('i-down')}</button>
    <button class="tb" type="button" data-pop="callout" aria-haspopup="menu" title="枠で囲む (ポイント・注意・メモ)" aria-label="枠で囲む">${icon('t-frame')}${icon('i-down')}</button>
    <button class="tb" type="button" data-cmd="image" title="画像を入れる" aria-label="画像を入れる">${icon('t-clip')}</button>
    <button class="tb" type="button" data-cmd="table" title="表を入れる" aria-label="表を入れる">${icon('t-table')}</button>
    <button class="tb" type="button" data-cmd="checklist" title="チェックリスト (行頭に [ ] と入力でも)" aria-label="チェックリスト">${icon('t-check')}</button>
    <button class="tb" type="button" data-pop="comment" aria-haspopup="menu" title="コメント" aria-label="コメント">${icon('t-comment')}${icon('i-down')}</button>
    <button class="tb" type="button" data-pop="size" aria-haspopup="menu" title="文字の大きさ・上付き・下付き" aria-label="文字の大きさ">${icon('t-size')}${icon('i-down')}</button>
    <button class="tb" type="button" data-pop="list" aria-haspopup="menu" title="リスト (行頭に - や 1. と入力でも)" aria-label="リスト">${icon('t-list')}${icon('i-down')}</button>
    <span class="tb-split">
      <button class="tb" type="button" data-cmd="foreColor" title="文字色 (今の色で塗る)" aria-label="文字色"><span class="glyph-a">A</span><i class="color-bar" data-bar="fore"></i></button>
      <button class="tb caret-btn" type="button" data-pop="fore" aria-haspopup="menu" title="文字色を選ぶ" aria-label="文字色を選ぶ">${icon('i-down')}</button>
    </span>
    <span class="tb-split">
      <button class="tb" type="button" data-cmd="hiliteColor" title="背景色 (今の色で塗る)" aria-label="背景色">${icon('t-hilite')}<i class="color-bar" data-bar="back"></i></button>
      <button class="tb caret-btn" type="button" data-pop="hilite" aria-haspopup="menu" title="背景色を選ぶ" aria-label="背景色を選ぶ">${icon('i-down')}</button>
    </span>
  </span>
  <button class="tb tb-collapse" type="button" data-cmd="collapse" title="ツールバーをたたむ / ひらく" aria-label="ツールバーをたたむ" aria-expanded="true">${icon('t-chevrons')}</button>`;

// host の中にツールバーと本文を作る。
// options: { html, placeholder, onChange(), toast(msg), askText({title,label,value}) → Promise<string|null> }
export function createEditor(host, { html = '', placeholder = '', onChange = () => {}, toast = () => {}, askText }) {
  host.innerHTML = `<div class="rte-toolbar" role="toolbar" aria-label="書式">${TOOLBAR}</div>
    <div class="rte" contenteditable="true" role="textbox" aria-multiline="true" aria-label="ノート本文" spellcheck="false" data-placeholder="${esc(placeholder)}"></div>
    <input type="file" accept="image/*" hidden data-image>`;
  const toolbar = host.querySelector('.rte-toolbar');
  const rte = host.querySelector('.rte');
  const fileInput = host.querySelector('[data-image]');
  rte.innerHTML = html || '<p><br></p>';
  const tools = { fore: '#d6404b', back: '#fff3a3', size: null, painter: null };
  const bar = (k) => toolbar.querySelector(`[data-bar="${k}"]`);
  bar('fore').style.setProperty('--c', tools.fore);
  bar('back').style.setProperty('--c', tools.back);
  let collapsed = false;
  try { collapsed = localStorage.getItem(COLLAPSE_KEY) === '1'; } catch { /* 覚えられなくてもよい */ }
  const setCollapsed = (on) => {
    collapsed = on;
    toolbar.classList.toggle('is-collapsed', on);
    const b = toolbar.querySelector('[data-cmd="collapse"]');
    b.setAttribute('aria-expanded', !on);
    b.setAttribute('aria-label', on ? 'ツールバーをひらく' : 'ツールバーをたたむ');
    try { localStorage.setItem(COLLAPSE_KEY, on ? '1' : '0'); } catch { /* 同上 */ }
  };
  setCollapsed(collapsed);

  const watch = new AbortController();
  const on = (el, type, fn, opts = {}) => el.addEventListener(type, fn, { ...opts, signal: watch.signal });
  document.execCommand('defaultParagraphSeparator', false, 'p');

  // 本文が空のときだけ案内の文を出す
  const isBlank = () => !rte.textContent.replaceAll(ZW, '').trim() && !rte.querySelector('img,table,hr,li,pre');
  const updateEmpty = () => rte.classList.toggle('is-empty', isBlank());
  const changed = () => { updateEmpty(); onChange(); };
  updateEmpty();

  // --- 選択範囲 (ツールバーやダイアログでフォーカスが外れても戻せるように覚えておく) ---
  let savedRange = null;
  on(document, 'selectionchange', () => {
    const sel = getSelection();
    if (sel.rangeCount && rte.contains(sel.anchorNode)) { savedRange = sel.getRangeAt(0).cloneRange(); updateToolState(); }
  });
  function restoreSelection() {
    rte.focus();
    if (savedRange && rte.contains(savedRange.startContainer)) {
      const sel = getSelection();
      sel.removeAllRanges();
      sel.addRange(savedRange);
    }
  }
  function exec(cmd, value = null, css = false) {
    restoreSelection();
    document.execCommand('styleWithCSS', false, css);
    document.execCommand(cmd, false, value);
    document.execCommand('styleWithCSS', false, false);
    if (/List$/.test(cmd)) unnestList();
    convertFonts();
    updateToolState();
    changed();
  }
  const qs = (cmd) => { try { return document.queryCommandState(cmd); } catch { return false; } };
  function updateToolState() {
    toolbar.querySelectorAll('[data-cmd="bold"],[data-cmd="italic"],[data-cmd="strikeThrough"],[data-cmd="underline"]').forEach((b) => b.setAttribute('aria-pressed', qs(b.dataset.cmd)));
    const block = blockOf(getSelection().anchorNode);
    toolbar.querySelectorAll('[data-block]').forEach((b) => b.setAttribute('aria-pressed', block?.tagName === b.dataset.block.toUpperCase()));
  }
  // カーソルのある行 (ブロック)
  function blockOf(node) {
    let el = node && (node.nodeType === 1 ? node : node.parentElement);
    while (el && el !== rte && !/^(P|DIV|H[1-6]|LI|BLOCKQUOTE|PRE)$/.test(el.tagName)) el = el.parentElement;
    return el && rte.contains(el) ? el : null;
  }
  const caretRange = () => { const s = getSelection(); return s.rangeCount && s.isCollapsed && rte.contains(s.anchorNode) ? s : null; };

  // 文字の大きさ: fontSize 7 で仮に包んでから、指定の px の span に置きかえる
  function convertFonts() {
    const spans = [];
    rte.querySelectorAll('font[size="7"]').forEach((f) => {
      const span = document.createElement('span');
      if (tools.size) span.style.fontSize = tools.size;
      span.append(...f.childNodes);
      f.replaceWith(span);
      spans.push(span);
    });
    if (spans.length && spans.some((s) => s.textContent)) {
      const r = document.createRange();
      r.setStartBefore(spans[0]);
      r.setEndAfter(spans[spans.length - 1]);
      const sel = getSelection();
      sel.removeAllRanges();
      sel.addRange(r);
      savedRange = r.cloneRange();
    }
  }
  const setFontSize = (px) => { tools.size = px; exec('fontSize', '7'); };
  function setBlock(tag) {
    restoreSelection();
    const cur = blockOf(getSelection().anchorNode)?.tagName.toLowerCase();
    exec('formatBlock', cur === tag ? 'p' : tag);
  }
  function toggleChecklist() {
    restoreSelection();
    let ul = blockOf(getSelection().anchorNode)?.closest('ul');
    if (!ul || !rte.contains(ul)) {
      document.execCommand('insertUnorderedList');
      ul = blockOf(getSelection().anchorNode)?.closest('ul');
    }
    if (ul) ul.classList.toggle('checklist');
    unnestList();
    changed();
  }
  function insertTable() {
    const row = `<tr>${'<td><br></td>'.repeat(3)}</tr>`;
    exec('insertHTML', `<table><tbody><tr><th>用語</th><th>説明</th><th>メモ</th></tr>${row}${row}</tbody></table><p><br></p>`);
  }
  // 選んでいる部分の HTML (枠・コメントで包むため)
  function selectedHtml() {
    if (!savedRange || savedRange.collapsed) return '';
    const div = document.createElement('div');
    div.append(savedRange.cloneContents());
    return div.innerHTML;
  }
  function insertCallout(kind) {
    const label = CALLOUTS.find(([k]) => k === kind)[1];
    const inner = selectedHtml() || '<br>';
    exec('insertHTML', `<div class="callout callout-${kind}" data-label="${label}"><p>${inner}</p></div><p><br></p>`);
  }
  async function addComment() {
    const inner = selectedHtml();
    if (!inner) { toast('コメントを付けたい文字を選んでください'); return; }
    const range = savedRange.cloneRange();
    const text = await askText?.({ title: 'コメントを付ける', label: 'コメント' });
    if (!text) return;
    savedRange = range;
    exec('insertHTML', `<span class="comment" data-comment="${esc(text)}" title="${esc(text)}">${inner}</span>${ZW}`);
  }
  function removeComment() {
    restoreSelection();
    const n = getSelection().anchorNode;
    const c = n && (n.nodeType === 1 ? n : n.parentElement).closest('.comment');
    if (!c || !rte.contains(c)) { toast('コメントの付いた文字を選んでください'); return; }
    c.replaceWith(...c.childNodes);
    changed();
  }
  // 画像: 長い辺 1280px の JPEG にしてから入れる (保存データが大きくなりすぎないように)
  async function insertImage(file) {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      const k = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(bmp.width * k);
      canvas.height = Math.round(bmp.height * k);
      canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
      bmp.close?.();
      exec('insertHTML', `<img src="${canvas.toDataURL('image/jpeg', 0.82)}" alt=""><p><br></p>`);
    } catch {
      toast('この画像は読み込めませんでした。JPEG / PNG の画像を選んでください');
    }
  }
  on(fileInput, 'change', () => { const f = fileInput.files[0]; fileInput.value = ''; if (f) insertImage(f); });

  // 書式のコピー: 押した時点の書式を覚え、次に選んだ文字へ塗る
  function capturePainter() {
    restoreSelection();
    const n = getSelection().anchorNode;
    const el = n && (n.nodeType === 1 ? n : n.parentElement);
    if (!el || !rte.contains(el)) { toast('先に、書式をコピーしたい文字を選んでください'); return; }
    let back = 'transparent';
    for (let x = el; x && x !== rte; x = x.parentElement) {
      const bg = getComputedStyle(x).backgroundColor;
      if (bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') { back = bg; break; }
    }
    tools.painter = {
      bold: qs('bold'), italic: qs('italic'), underline: qs('underline'), strikeThrough: qs('strikeThrough'),
      color: getComputedStyle(el).color, back, size: getComputedStyle(el).fontSize,
    };
    toolbar.querySelector('[data-cmd="painter"]').setAttribute('aria-pressed', 'true');
    toast('塗りたい文字を選んでください');
  }
  on(rte, 'mouseup', () => {
    const p = tools.painter;
    const sel = getSelection();
    if (!p || sel.isCollapsed) return;
    tools.painter = null;
    toolbar.querySelector('[data-cmd="painter"]').setAttribute('aria-pressed', 'false');
    savedRange = sel.getRangeAt(0).cloneRange();
    for (const cmd of ['bold', 'italic', 'underline', 'strikeThrough']) if (qs(cmd) !== p[cmd]) document.execCommand(cmd);
    document.execCommand('styleWithCSS', false, true);
    document.execCommand('foreColor', false, p.color);
    document.execCommand('hiliteColor', false, p.back);
    document.execCommand('styleWithCSS', false, false);
    setFontSize(p.size);
  });

  const actions = {
    undo: () => exec('undo'),
    redo: () => exec('redo'),
    painter: () => {
      if (tools.painter) { tools.painter = null; toolbar.querySelector('[data-cmd="painter"]').setAttribute('aria-pressed', 'false'); return; }
      capturePainter();
    },
    removeFormat: () => exec('removeFormat'),
    bold: () => exec('bold'),
    italic: () => exec('italic'),
    strikeThrough: () => exec('strikeThrough'),
    underline: () => exec('underline'),
    marker: () => exec('hiliteColor', '#fff3a3', true),
    image: () => fileInput.click(),
    table: insertTable,
    checklist: toggleChecklist,
    foreColor: () => exec('foreColor', tools.fore, true),
    hiliteColor: () => exec('hiliteColor', tools.back, true),
    collapse: () => setCollapsed(!collapsed),
  };

  // --- プルダウン ---
  const swatches = (list, none) => '<div class="swatches">'
    + list.map(([l, c]) => `<button type="button" data-i="${c}" style="--c:${c}" title="${l}" aria-label="${l}"></button>`).join('')
    + `<button type="button" class="none" data-i="" title="${none}" aria-label="${none}"></button></div>`;
  const pops = {
    heading: {
      html: [['h1', '大見出し', 20, '#'], ['h2', '中見出し', 17, '##'], ['h3', '小見出し', 15, '###'], ['h4', '見出し4', 13.5, '####'], ['p', '本文', 13, '']]
        .map(([t, l, s, md]) => `<button type="button" data-i="${t}"><span style="font-size:${s}px;font-weight:${t === 'p' ? 400 : 700}">${l}</span><small class="hint">${md}</small></button>`).join(''),
      run: (v) => exec('formatBlock', v),
    },
    block: {
      html: `<button type="button" data-i="code"><code class="kbd">{ }</code>コードブロック<small class="hint">\`\`\`</small></button>
        <button type="button" data-i="quote"><span class="kbd">❝</span>引用<small class="hint">&gt;</small></button>
        <button type="button" data-i="hr"><span class="kbd">―</span>区切り線<small class="hint">---</small></button>`,
      run: (v) => (v === 'code' ? exec('formatBlock', 'pre') : v === 'quote' ? exec('formatBlock', 'blockquote') : exec('insertHorizontalRule')),
    },
    callout: {
      html: CALLOUTS.map(([k, l]) => `<button type="button" data-i="${k}"><span class="callout-dot callout-${k}"></span>${l}の枠</button>`).join(''),
      run: insertCallout,
    },
    comment: {
      html: `<button type="button" data-i="add">${icon('t-comment')}選んだ文字にコメント</button><button type="button" data-i="remove">${icon('t-eraser')}コメントを外す</button>`,
      run: (v) => (v === 'add' ? addComment() : removeComment()),
    },
    size: {
      html: '<p class="pop-title">文字の大きさ</p>' + SIZES.map(([l, px]) => `<button type="button" data-i="${px}"><span style="font-size:${px};min-width:54px">${l}</span><small class="hint">${px}</small></button>`).join('')
        + '<hr><button type="button" data-i="superscript">x<sup>2</sup>&nbsp;上付き</button><button type="button" data-i="subscript">x<sub>2</sub>&nbsp;下付き</button>',
      run: (v) => (v.endsWith('px') ? setFontSize(v) : exec(v)),
    },
    list: {
      html: `<button type="button" data-i="insertUnorderedList">${icon('t-list')}箇条書き<small class="hint">-</small></button>
        <button type="button" data-i="insertOrderedList"><b class="kbd">1.</b>番号付き<small class="hint">1.</small></button>
        <button type="button" data-i="checklist">${icon('t-check')}チェックリスト<small class="hint">[ ]</small></button>
        <hr><button type="button" data-i="indent">→&nbsp;字下げ<small class="hint">Tab</small></button>
        <button type="button" data-i="outdent">←&nbsp;字下げを戻す<small class="hint">Shift+Tab</small></button>`,
      run: (v) => (v === 'checklist' ? toggleChecklist() : exec(v)),
    },
    fore: {
      html: '<p class="pop-title">文字色</p>' + swatches(FORE, '元の色'),
      run: (v) => {
        if (!v) { exec('foreColor', getComputedStyle(rte).color, true); return; }
        tools.fore = v; bar('fore').style.setProperty('--c', v); exec('foreColor', v, true);
      },
    },
    hilite: {
      html: '<p class="pop-title">背景色</p>' + swatches(BACK, 'なし'),
      run: (v) => {
        if (!v) { exec('hiliteColor', 'transparent', true); return; }
        tools.back = v; bar('back').style.setProperty('--c', v); exec('hiliteColor', v, true);
      },
    },
  };
  let pop = document.getElementById('rtePop');
  if (!pop) { pop = document.createElement('div'); pop.id = 'rtePop'; pop.className = 'menu pop'; pop.setAttribute('role', 'menu'); pop.hidden = true; document.body.append(pop); }
  let popOwner = null;
  function openPop(btn) {
    const def = pops[btn.dataset.pop];
    pop.innerHTML = def.html;
    pop.hidden = false;
    const r = btn.getBoundingClientRect();
    pop.style.left = `${Math.max(8, Math.min(r.left, innerWidth - pop.offsetWidth - 8))}px`;
    pop.style.top = `${r.bottom + 6}px`;
    popOwner = btn;
    btn.setAttribute('aria-expanded', 'true');
  }
  function closePop() {
    if (pop.hidden) return;
    pop.hidden = true;
    popOwner?.setAttribute('aria-expanded', 'false');
    popOwner = null;
  }
  // ツールバー・プルダウンを押しても、本文で選んでいる文字が外れないようにする
  [toolbar, pop].forEach((el) => on(el, 'mousedown', (e) => { if (e.target.closest('button')) e.preventDefault(); }));
  on(toolbar, 'click', (e) => {
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    if (b.dataset.pop) { const same = popOwner === b; closePop(); if (!same) openPop(b); return; }
    closePop();
    if (b.dataset.block) setBlock(b.dataset.block);
    else actions[b.dataset.cmd]?.();
  });
  on(pop, 'click', (e) => {
    const b = e.target.closest('[data-i]');
    if (!b || !popOwner) return;
    const def = pops[popOwner.dataset.pop];
    closePop();
    def.run(b.dataset.i);
  });
  on(document, 'pointerdown', (e) => { if (!pop.hidden && !pop.contains(e.target) && !e.target.closest('[data-pop]')) closePop(); });
  on(document, 'keydown', (e) => { if (e.key === 'Escape') closePop(); });
  on(window, 'resize', closePop);
  on(document, 'scroll', closePop, { capture: true });

  // =========================================================
  // Markdown の書き方に反応する
  // =========================================================
  // 行頭の記号 + スペース → 見出し・箇条書き・番号・引用・チェックリスト
  const BLOCK_RULE = /^([#＃]{1,4}|[-*+＊－]|\d+[.．]|[>＞]|\[[ xX]?\]|［[ 　]?］)[  　]$/;
  function blockRule() {
    const sel = caretRange();
    if (!sel) return false;
    const block = blockOf(sel.anchorNode) || rte;
    if (block.closest('pre')) return false;
    const r = document.createRange();
    r.selectNodeContents(block);
    r.setEnd(sel.anchorNode, sel.anchorOffset);
    const m = r.toString().replaceAll(ZW, '').match(BLOCK_RULE);
    if (!m) return false;
    const mark = m[1].replace(/＃/g, '#').replace(/[＊－]/, '-').replace('．', '.').replace('＞', '>');
    const inLi = block.tagName === 'LI';
    if (inLi && !/^[[［]/.test(mark)) return false;
    sel.removeAllRanges();
    sel.addRange(r);
    document.execCommand('delete');
    const isList = !mark.startsWith('#') && mark !== '>';
    if (inLi) blockOf(getSelection().anchorNode)?.closest('ul')?.classList.add('checklist');
    else if (isList && block !== rte) makeList(block, /^\d/.test(mark) ? 'ol' : 'ul', /^[[［]/.test(mark));
    else if (mark.startsWith('#')) document.execCommand('formatBlock', false, `h${mark.length}`);
    else if (mark === '>') document.execCommand('formatBlock', false, 'blockquote');
    else if (/^\d/.test(mark)) document.execCommand('insertOrderedList');
    else document.execCommand('insertUnorderedList');
    unnestList();
    return true;
  }
  // 行をリストに変える。ブラウザの機能だと前のリストとくっついてしまう (チェックリストと箇条書きが混ざる) ので自分で作る
  function makeList(block, tag, check) {
    const list = document.createElement(tag);
    if (check) list.className = 'checklist';
    const li = document.createElement('li');
    li.append(...block.childNodes);
    if (!li.textContent.replaceAll(ZW, '') && !li.querySelector('img')) li.innerHTML = '<br>';
    list.append(li);
    block.replaceWith(list);
    const r = document.createRange();
    r.setStart(li, 0);
    r.collapse(true);
    const sel = getSelection();
    sel.removeAllRanges();
    sel.addRange(r);
  }
  // ブラウザによっては <p> の中にリストを作ってしまい、Enter 2回でリストを抜けられなくなるので、外に出す
  function unnestList() {
    const sel = getSelection();
    if (!sel.rangeCount) return;
    const { anchorNode: node, anchorOffset: offset } = sel;
    const list = blockOf(node)?.closest('ul, ol');
    const p = list?.parentElement;
    if (!p || p.tagName !== 'P' || !rte.contains(p)) return;
    p.before(...p.childNodes);
    p.remove();
    const r = document.createRange();
    r.setStart(node, Math.min(offset, node.nodeType === 3 ? node.length : node.childNodes.length));
    r.collapse(true);
    sel.removeAllRanges();
    sel.addRange(r);
  }
  // 文中の **太字** *斜体* ~~取り消し線~~ `コード` (閉じる記号を打った瞬間に変える)
  const INLINE_RULES = [
    [/\*\*([^*\s](?:[^*]*[^*\s])?)\*\*$/, 'strong'],
    [/~~([^~\s](?:[^~]*[^~\s])?)~~$/, 's'],
    [/`([^`]+)`$/, 'code'],
    [/(?:^|[^*])\*([^*\s](?:[^*]*[^*\s])?)\*$/, 'em'],
  ];
  function inlineRule() {
    const sel = caretRange();
    if (!sel || sel.anchorNode.nodeType !== 3) return false;
    const node = sel.anchorNode;
    if (node.parentElement.closest('code, pre')) return false;
    const text = node.data.slice(0, sel.anchorOffset);
    for (const [re, tag] of INLINE_RULES) {
      const m = text.match(re);
      if (!m) continue;
      const whole = m[0].slice(m[0].indexOf(tag === 'em' ? '*' : m[0][0]));
      const start = text.length - whole.length;
      const r = document.createRange();
      r.setStart(node, start);
      r.setEnd(node, sel.anchorOffset);
      r.deleteContents();
      const el = document.createElement(tag);
      el.textContent = m[1];
      r.insertNode(el);
      const after = document.createTextNode(ZW);
      el.after(after);
      const c = document.createRange();
      c.setStart(after, 1);
      c.collapse(true);
      sel.removeAllRanges();
      sel.addRange(c);
      return true;
    }
    return false;
  }
  let composing = false;
  on(rte, 'compositionstart', () => { composing = true; });
  on(rte, 'compositionend', () => { composing = false; if (blockRule() || inlineRule()) changed(); });
  on(rte, 'input', (e) => {
    if (!composing && !e.isComposing && /^insert(Text|CompositionText|FromComposition)$/.test(e.inputType)) {
      blockRule() || inlineRule();
    }
    // 中身を全部消したとき、ブラウザが段落を消してしまうので戻す
    if (!rte.firstElementChild && !rte.textContent) rte.innerHTML = '<p><br></p>';
    changed();
  });

  // Enter: 「```」でコードブロック、「---」で区切り線。コードブロックの中は改行、空行2つで抜ける
  on(rte, 'keydown', (e) => {
    if (e.isComposing || composing) return;
    if (e.key === 'Tab') {
      const li = blockOf(getSelection().anchorNode)?.closest('li');
      if (li) { e.preventDefault(); exec(e.shiftKey ? 'outdent' : 'indent'); }
      return;
    }
    if (e.key !== 'Enter' || e.shiftKey) return;
    const sel = caretRange();
    if (!sel) return;
    const block = blockOf(sel.anchorNode);
    const pre = block?.closest('pre');
    if (pre) {
      e.preventDefault();
      const rest = document.createRange();
      rest.setStart(sel.anchorNode, sel.anchorOffset);
      rest.setEnd(pre, pre.childNodes.length);
      const before = document.createRange();
      before.setStart(pre, 0);
      before.setEnd(sel.anchorNode, sel.anchorOffset);
      const head = document.createElement('div');
      head.append(before.cloneContents());
      if (!rest.toString() && /(<br>|\n)$/.test(head.innerHTML)) {
        // 最後の空行で Enter → コードブロックを抜ける (末尾の空行は消す)
        while (pre.lastChild) {
          const last = pre.lastChild;
          if (last.nodeName === 'BR' || (last.nodeType === 3 && !last.nodeValue.replace(/[\n​]/g, ''))) { last.remove(); continue; }
          if (last.nodeType === 3) last.nodeValue = last.nodeValue.replace(/\n+$/, '');
          break;
        }
        if (!pre.firstChild) pre.innerHTML = '<br>';
        const p = document.createElement('p');
        p.innerHTML = '<br>';
        pre.after(p);
        const r = document.createRange(); r.setStart(p, 0); r.collapse(true);
        sel.removeAllRanges(); sel.addRange(r);
      } else {
        document.execCommand('insertLineBreak');
      }
      changed();
      return;
    }
    const text = (block || rte).textContent.replaceAll(ZW, '').trim();
    if (text === '```' || text === '---' || text === 'ーーー') {
      e.preventDefault();
      const r = document.createRange();
      r.selectNodeContents(block || rte);
      sel.removeAllRanges(); sel.addRange(r);
      document.execCommand('delete');
      if (text === '```') document.execCommand('formatBlock', false, 'pre');
      else { document.execCommand('insertHorizontalRule'); document.execCommand('insertParagraph'); }
      changed();
    }
  });

  // 貼り付け: 文字だけにする。Markdown なら見た目にして入れる (よそのページの書式やスクリプトは持ち込まない)
  on(rte, 'paste', (e) => {
    const text = e.clipboardData.getData('text/plain');
    const img = [...e.clipboardData.files].find((f) => f.type.startsWith('image/'));
    e.preventDefault();
    if (!text && img) { savedRange = getSelection().getRangeAt(0).cloneRange(); insertImage(img); return; }
    const looksMd = /(^|\n)\s*(#{1,4}\s|[-*+]\s|\d+\.\s|>\s|```|\|.*\|)|\*\*.+\*\*|`[^`]+`/.test(text);
    if (looksMd && !blockOf(getSelection().anchorNode)?.closest('pre')) document.execCommand('insertHTML', false, renderMarkdown(text));
    else document.execCommand('insertText', false, text);
    changed();
  });
  // チェックリストの□を押すと、済/未済を切り替える
  on(rte, 'click', (e) => {
    const li = e.target.closest('ul.checklist > li');
    if (!li || e.clientX - li.getBoundingClientRect().left > 24) return;
    li.classList.toggle('done');
    changed();
  });

  // 保存用の HTML (見えない文字を消したもの)
  function cleanClone() {
    const clone = rte.cloneNode(true);
    const walker = document.createTreeWalker(clone, NodeFilter.SHOW_TEXT);
    const empty = [];
    while (walker.nextNode()) {
      const n = walker.currentNode;
      if (n.nodeValue.includes(ZW)) { n.nodeValue = n.nodeValue.replaceAll(ZW, ''); if (!n.nodeValue) empty.push(n); }
    }
    empty.forEach((n) => n.remove());
    return clone;
  }
  return {
    html: () => (isBlank() ? '' : cleanClone().innerHTML),
    markdown: () => (isBlank() ? '' : markdownOf(cleanClone())),
    focus: () => rte.focus(),
    destroy: () => { closePop(); watch.abort(); },
  };
}
