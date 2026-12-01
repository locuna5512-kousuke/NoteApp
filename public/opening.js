// オープニングと、本の上で眠るねこの絵 (アプリの画面とログイン画面で共通)。
// ふつうの script として <body> の先頭で読み込む (Supabase などの読み込みを待たずに、すぐ画面を覆うため)。
//
// <script src="opening.js" data-play></script>  … オープニングを流す (アプリの画面。開くたびに毎回)
// <script src="opening.js"></script>             … ねこの絵だけ使う (ログイン画面の左側)
//
// window.openingDone … オープニングが終わると解決する Promise (流さないときは、すぐ解決)
// window.catSvg()    … ねこの SVG の文字列 (耳・しっぽ・目・からだを別々に動かせるように分けて描いてある。動きは styles.css)
(function () {
  var CAT = '<svg class="cat" viewBox="0 0 200 140" aria-hidden="true" fill="none" stroke="#5b4a72" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">'
    + '<path class="spark s1" d="M28 30v12 M22 36h12" stroke="#b9a8d6" stroke-width="1.8"/>'
    + '<path class="spark s2" d="M176 50v10 M171 55h10" stroke="#b9a8d6" stroke-width="1.8"/>'
    + '<path class="spark s3" d="M156 14v8 M152 18h8" stroke="#b9a8d6" stroke-width="1.6"/>'
    + '<g class="zzz" fill="#9d8cc0" stroke="none" font-family="Georgia, serif" font-weight="700">'
    + '<text x="134" y="44" font-size="13">z</text><text x="146" y="30" font-size="16">z</text></g>'
    + '<g class="book book-b"><rect x="26" y="112" width="142" height="22" rx="5" fill="#a8b89a"/><path d="M36 123h118" stroke="#eef2e8" stroke-width="3"/></g>'
    + '<g class="book book-t"><rect x="38" y="91" width="124" height="22" rx="5" fill="#bfb0dc"/><path d="M48 102h104" stroke="#f3eefb" stroke-width="3"/></g>'
    + '<g class="kitty">'
    + '<path class="tail" d="M136 88c14 2 24-6 22-19"/>'
    + '<path class="ear ear-l" d="M60 60 64 34 84 49z" fill="#fff"/>'
    + '<path class="ear ear-r" d="M106 47 124 32 132 58z" fill="#fff"/>'
    + '<path class="body" d="M50 92c-6-29 12-47 45-48 32-1 50 19 45 48z" fill="#fff"/>'
    + '<path class="eyes-closed" d="M71 71c3 3 7 3 10 0 M105 71c3 3 7 3 10 0"/>'
    + '<g class="eyes-open" fill="#5b4a72" stroke="none"><ellipse cx="76" cy="70" rx="2.8" ry="3.6"/><ellipse cx="110" cy="70" rx="2.8" ry="3.6"/></g>'
    + '<path d="M90 78l3 2 3-2"/>'
    + '<ellipse cx="68" cy="79" rx="6" ry="3.5" fill="#f2c4cc" stroke="none" opacity=".85"/>'
    + '<ellipse cx="118" cy="79" rx="6" ry="3.5" fill="#f2c4cc" stroke="none" opacity=".85"/>'
    + '</g></svg>';
  window.catSvg = function () { return CAT; };

  var me = document.currentScript;
  var calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!me || !me.hasAttribute('data-play')) { window.openingDone = Promise.resolve(); return; }
  if (calm) { // 動きを減らす設定なら流さない (ログインがまだなら、すぐログイン画面へ)
    if (window.openingRedirect) location.replace(window.openingRedirect);
    window.openingDone = Promise.resolve();
    return;
  }

  // 本が落ちてきて、ねこが飛び乗って眠り、目を覚ます → タイトル → 中身の画面へ
  var op = document.createElement('div');
  op.className = 'opening';
  op.setAttribute('aria-hidden', 'true');
  op.innerHTML = '<div class="op-stage"><div class="op-art">' + CAT + '</div>'
    + '<p class="op-title"></p><p class="op-sub">PC で書いて、スマホで復習。</p></div>'
    + '<button class="op-skip" type="button" tabindex="-1">スキップ</button>';
  var title = op.querySelector('.op-title');
  Array.from('AIといっしょ').forEach(function (ch, i) {
    var s = document.createElement('span');
    s.textContent = ch;
    s.style.setProperty('--i', i);
    title.appendChild(s);
  });
  document.body.appendChild(op);
  document.body.classList.add('with-opening');
  var cat = op.querySelector('.cat');

  var finish;
  window.openingDone = new Promise(function (resolve) { finish = resolve; });
  var timers = [];
  var ended = false;
  function end() {
    if (ended) return;
    ended = true;
    timers.forEach(clearTimeout);
    document.removeEventListener('keydown', end);
    // ログインがまだなら、下の画面を見せずにそのままログイン画面へ (index.html の先頭で決める)
    if (window.openingRedirect) { location.replace(window.openingRedirect); return; }
    finish(); // ホームを出してもらう
    op.classList.add('leaving');
    document.body.classList.add('revealed');
    setTimeout(function () { op.remove(); document.body.classList.remove('with-opening'); }, 650);
  }
  timers.push(setTimeout(function () { cat.classList.add('awake'); }, 2300)); // 目を覚ます
  timers.push(setTimeout(end, 4300));
  op.addEventListener('click', end);
  document.addEventListener('keydown', end);
})();
