{
const R = {asia:'アジア', europe:'ヨーロッパ', africa:'アフリカ', north:'きたアメリカ', south:'みなみアメリカ', oceania:'オセアニア'};
const RK = Object.keys(R), BY = Object.fromEntries(COUNTRIES.map(c => [c.code, c]));
const PER = 10;                       // 1回の問題数
const app = document.getElementById('app'), $ = s => app.querySelector(s), $$ = s => [...app.querySelectorAll(s)];
const shuffle = a => { a = [...a]; for (let i = a.length; i > 1;) { const j = Math.random() * i-- | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };

/* 記録（この端末の中だけ） weak=にがて(あと何回正解で卒業か) got=おぼえた seen=出た回数 */
let S = {region:'all', level:1, input:'voice', weak:{}, got:{}, seen:{}};
try { S = {...S, ...JSON.parse(localStorage.getItem('kokki') || '{}')}; } catch {}
const save = () => { try { localStorage.setItem('kokki', JSON.stringify(S)); } catch {} };

/* ---- 声を出す・音 ---- */
let voice = null, ac = null, sayId = 0;
const synth = window.speechSynthesis;
const pickVoice = () => { const v = synth ? synth.getVoices().filter(v => /^ja/i.test(v.lang)) : []; voice = v.find(v => /Google|Kyoko|Nanami|O-Ren/i.test(v.name)) || v[0] || null; };
pickVoice(); synth?.addEventListener?.('voiceschanged', pickVoice);
function speakDevice(text, rate = .95) {
  const id = ++sayId;
  if (!synth) return Promise.resolve();
  synth.cancel();
  return new Promise(ok => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'ja-JP'; u.rate = rate; u.pitch = 1.15; if (voice) u.voice = voice;
    const t = setTimeout(ok, 1500 + text.length * 300);
    u.onend = u.onerror = () => { clearTimeout(t); ok(); };
    window._u = u;                    // 途中で消えて止まる不具合よけ
    setTimeout(() => id === sayId ? synth.speak(u) : ok(), 60);
  });
}
// 録音は voice-数字.bin にまとめてあり、VOICES[名前]=[ファイル番号,始まり,長さ]。使う所だけ読み込む。
// 1つの <audio> を使い回すのは、iPhoneで最初のタップのあとも鳴らし続けるため
const player = new Audio(); player.preload = 'auto';
const SILENT = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';
addEventListener('click', () => { player.src = SILENT; player.play().catch(() => {}); }, {once: true, capture: true});
const hush = () => { sayId++; synth?.cancel(); player.pause(); };
const clips = {}, whole = {};
function clip(name) {
  return clips[name] ||= (async () => {
    const [n, at, len] = VOICES[name], url = `voice-${n}.bin`;
    let buf = whole[n] && await whole[n], from = at;
    if (!buf) {
      const res = await fetch(url, {headers: {Range: `bytes=${at}-${at + len - 1}`}});
      if (!res.ok) throw Error(res.status);
      if (res.status === 206) from = 0; else whole[n] = res.clone().arrayBuffer();
      buf = await res.arrayBuffer();
    }
    return URL.createObjectURL(new Blob([buf.slice(from, from + len)], {type: 'audio/mpeg'}));
  })().catch(e => { delete clips[name]; throw e; });
}
const preload = c => ['o', 'p', 'x', 'q'].forEach(k => clip(`${c}-${k}`).catch(() => {}));
async function say(files, text) {
  hush(); const id = sayId;
  for (const f of [files].flat()) {
    const src = await Promise.race([clip(f).catch(() => ''), new Promise(r => setTimeout(r, 5000, ''))]);
    if (id !== sayId) return;
    const ok = src && await new Promise(done => {
      const end = v => { clearTimeout(t); player.onended = player.onerror = null; done(v); }, t = setTimeout(() => end(false), 12000);
      player.onended = () => end(true); player.onerror = () => end(false);
      player.src = src; player.play().catch(() => id === sayId && end(false));
      const stop = setInterval(() => { if (id !== sayId) { clearInterval(stop); end(true); } else if (!player.onended) clearInterval(stop); }, 100);
    });
    if (id !== sayId) return;
    if (!ok) return speakDevice(text);
  }
}
function tone(list) {
  try {
    ac ||= new (window.AudioContext || window.webkitAudioContext)(); ac.resume();
    list.forEach(([f, at, len]) => {
      const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + at;
      o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(.25, t); g.gain.exponentialRampToValueAtTime(.001, t + len);
      o.connect(g).connect(ac.destination); o.start(t); o.stop(t + len);
    });
  } catch {}
}
const ding = () => tone([[988, 0, .2], [784, .16, .45]]), boo = () => tone([[220, 0, .3]]);

/* ---- 声の答えを国の名前と照らし合わせる ---- */
const SMALL = {ぁ:'あ',ぃ:'い',ぅ:'う',ぇ:'え',ぉ:'お',ゃ:'や',ゅ:'ゆ',ょ:'よ',っ:'',ゎ:'わ',ぢ:'じ',づ:'ず',を:'お'};
const norm = s => s.normalize('NFKC').toLowerCase()
  .replace(/ヴァ/g,'バ').replace(/ヴィ/g,'ビ').replace(/ヴェ/g,'ベ').replace(/ヴォ/g,'ボ').replace(/ヴ/g,'ブ')
  .replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 96))
  .replace(/[ぁぃぅぇぉゃゅょっゎぢづを]/g, c => SMALL[c]).replace(/[^\p{L}\p{N}]|ー/gu, '');
const WORDS = new Map();              // 言い方 → その言い方で正解になる国
for (const c of COUNTRIES) for (const w of [c.name, c.yomi, ...c.alias]) { const k = norm(w); WORDS.set(k, (WORDS.get(k) || new Set()).add(c.code)); }
const KEYS = [...WORDS.keys()];
function dist(a, b) {
  let p = Array.from({length: b.length + 1}, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const q = [i]; for (let j = 1; j <= b.length; j++) q[j] = Math.min(p[j] + 1, q[j-1] + 1, p[j-1] + (a[i-1] !== b[j-1])); p = q; }
  return p[b.length];
}
// 聞こえた言葉に入っている国。長い名前の一部（インドネシアの中のインド）は数えない
function heard(text) {
  const t = norm(text), hit = KEYS.filter(k => t.includes(k)), out = new Set();
  let rest = t;
  for (const k of hit.sort((a, b) => b.length - a.length)) if (rest.includes(k)) { rest = rest.split(k).join('|'); WORDS.get(k).forEach(c => out.add(c)); }
  return out;
}
// 'ok' 正解 / 国コード＝別の国 / null＝聞き取れない
function judge(code, texts) {
  const sets = texts.map(heard);
  if (sets.some(s => s.has(code))) return 'ok';
  const other = sets.find(s => s.size);
  if (other) return [...other][0];
  for (const t of texts) {            // 少し発音がちがっても、いちばん近い国なら認める
    const n = norm(t).replace(/(です|だよ|かな|だと思う)$/, '');
    if (n.length < 2) continue;
    const best = KEYS.map(k => [dist(n, k), k]).sort((a, b) => a[0] - b[0]);
    const [d, k] = best[0];
    if (k.length > 2 && d <= Math.max(1, Math.floor(k.length * .34)) && best.some(b => b[0] === d && WORDS.get(b[1]).has(code))) return 'ok';
  }
  return null;
}
// 言いかけで決めてよいか（ギニア…ビサウ のように続きがある名前は最後まで待つ）
const early = code => { const own = KEYS.filter(k => WORDS.get(k).has(code)); return !KEYS.some(k => !WORDS.get(k).has(code) && own.some(o => k.includes(o))); };

/* ---- 声を聞く ---- */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null;
function stopRec() { if (rec) { const r = rec; rec = null; r.onresult = r.onend = r.onerror = null; try { r.abort(); } catch {} } }
function listen(code, onText) {       // → {texts} か {err}
  stopRec(); hush();
  return new Promise(ok => {
    const r = rec = new SR(); let texts = [], err = '', over = false, closing = 0;
    const quick = early(code), timer = setTimeout(() => { try { r.stop(); } catch {} finish(1200); }, 9000);
    const end = () => { if (over) return; over = true; clearTimeout(timer); clearTimeout(closing); if (rec === r) rec = null; ok({texts, err}); };
    const finish = ms => { clearTimeout(closing); closing = setTimeout(() => { try { r.abort(); } catch {} end(); }, ms); };
    r.lang = 'ja-JP'; r.interimResults = true; r.maxAlternatives = 5; r.continuous = false;
    r.onresult = e => {
      const last = e.results[e.results.length - 1], lead = [...e.results].slice(0, -1).map(x => x[0].transcript).join('');
      texts = [...last].map(a => lead + a.transcript).concat([...last].map(a => a.transcript));
      onText(texts[0]);
      if (last.isFinal || quick && texts.some(t => heard(t).has(code))) { try { r.stop(); } catch {} finish(500); }
    };
    r.onerror = e => { err = e.error; if (err !== 'no-speech') finish(300); };
    r.onend = end;
    try { r.start(); } catch { err = 'audio-capture'; end(); }
  });
}

/* ---- 地図 ---- */
function map({region, code, tap, wide}) {
  let [x, y, w, h] = region ? MAP.box[region] : [0, 0, MAP.w, MAP.h - 20];
  const u = w / 100, path = c => { const k = BY[c]?.region, on = !region || k === region;
    return `<path d="${MAP.shape[c]}" ${k ? `data-r="${k}"` : ''} class="${on || code === c ? '' : 'off'}" style="fill:${c === code ? 'var(--red)' : k ? `var(--${k})` : '#7f9bbd'}"/>`; };
  const dot = c => { const [a, b] = MAP.pos[c]; return `<circle cx="${a}" cy="${b}" r="${u * .7}" style="fill:var(--${BY[c].region})"/>`; };
  let extra = region ? COUNTRIES.filter(c => c.region === region && MAP.pos[c.code][2]).map(c => dot(c.code)).join('') : '';
  if (code) {
    const [a, b] = MAP.pos[code], s = u * (wide ? 1.4 : 1.1);
    extra += `<path class="pin" d="M${a} ${b}l${-3*s} ${-5*s}a${3.5*s} ${3.5*s} 0 1 1 ${6*s} 0z"/>`;
  }
  return `<svg class="map" role="img" aria-label="${region ? R[region] : 'せかい'}の ちず" viewBox="${x} ${y} ${w} ${h}">${Object.keys(MAP.shape).map(path).join('')}${extra}</svg>`;
}
const urls = {}, flag = c => `<img class="flag" data-f="${c}" src="${urls[c] ||= URL.createObjectURL(new Blob([FLAGS[c]], {type: 'image/svg+xml'}))}" alt="">`;
const both = c => c.name === c.yomi ? c.name : `${c.yomi}<br><small>（${c.name}）</small>`;

/* ---- はじめの画面 ---- */
// 地域をしぼって国が10に足りないときは、有名な順に足して10にする
const scope = () => {
  const all = COUNTRIES.filter(c => S.region === 'all' || c.region === S.region);
  let lv = S.level; while (lv < 3 && all.filter(c => c.level <= lv).length < PER) lv++;
  const base = all.filter(c => c.level <= S.level), more = shuffle(all.filter(c => c.level > S.level && c.level <= lv)).sort((a, b) => a.level - b.level);
  return [...base, ...more.slice(0, Math.max(0, PER - base.length))];
};
const weakFlags = () => COUNTRIES.filter(c => S.weak['f:' + c.code]);
function home() {
  stopRec(); hush(); Q = null;
  const n = scope().length, w = weakFlags().length;
  const press = (k, v, t, st = '') => `<button data-${k}="${v}" ${st} aria-pressed="${String(S[{r:'region',l:'level',i:'input'}[k]]) === String(v)}">${t}</button>`;
  app.innerHTML = `<h1>こっき おぼえよう</h1>
  <button id="book"><span class="fl">${['jp', 'fr', 'br', 'ke'].map(flag).join('')}</span><span>こっき ずかん<small>みて きいて おぼえる</small></span></button>
  ${map({region: S.region === 'all' ? null : S.region})}
  <div class="row">${press('r', 'all', 'ぜんぶ')}${RK.map(k => press('r', k, R[k], `style="--c:var(--${k})"`)).join('')}</div>
  <div class="go"><button class="main" id="flagq">こっき クイズ</button>
  <button id="regq" class="wide">どこの ちいき？<small>アジア？ ヨーロッパ？</small></button>
  ${w ? `<button id="weak" style="grid-column:1/-1">にがてな こっき<small>${w}こ あるよ</small></button>` : ''}</div>
  <p class="lab">むずかしさ（いま ${n}かこく）</p><div class="row">${press('l', 1, 'やさしい')}${press('l', 2, 'ふつう')}${press('l', 3, 'ぜんぶの くに')}</div>
  <p class="lab">こたえかた</p><div class="row">${press('i', 'voice', 'こえで こたえる')}${press('i', 'pick', '4つから えらぶ')}</div>
  <p style="font-size:13px;opacity:.85">こえ：VOICEVOX:ずんだもん</p>
  ${SR ? '' : '<p class="tip">このブラウザは声の聞き取りができないため、4つから選ぶ形で出します。iPhoneはSafari、AndroidはChromeで開いてください。</p>'}`;
  const set = (k, key, f = x => x) => $$(`.row [data-${k}]`).forEach(b => b.onclick = () => { S[key] = f(b.dataset[k]); save(); home(); });
  set('r', 'region'); set('l', 'level', Number); set('i', 'input');
  $$('.map path[data-r]').forEach(p => p.onclick = () => { S.region = S.region === 'all' ? p.dataset.r : 'all'; save(); home(); });
  $('#flagq').onclick = () => start('f', choose('f'));
  $('#regq').onclick = () => start('r', choose('r'));
  $('#book').onclick = book;
  if (w) $('#weak').onclick = () => start('f', shuffle(weakFlags()).slice(0, PER));
  scrollTo(0, 0);
}
// にがてな国を最大4つ、のこりは出た回数の少ない国から
function choose(kind) {
  const pool = shuffle(kind === 'r' ? COUNTRIES.filter(c => c.level <= S.level) : scope());
  const weak = pool.filter(c => S.weak[kind + ':' + c.code]).slice(0, 4);
  const rest = pool.filter(c => !weak.includes(c)).sort((a, b) => (S.seen[kind + ':' + a.code] || 0) - (S.seen[kind + ':' + b.code] || 0));
  return shuffle([...weak, ...rest.slice(0, PER - weak.length)]);
}

/* ---- クイズ ---- */
let Q = null;
let noVoice = !SR;
function start(kind, list) {
  Q = {kind, list: list.map((c, i) => ({c, again: false, type: kind === 'r' && i % 2 ? 'B' : 'A'})), total: list.length, done: 0, first: 0, missed: new Set(), hello: true};
  ask();
}
const frame = body => {
  app.innerHTML = `<div class="top"><button id="quit">やめる</button><div class="bar" role="img" aria-label="${Q.total}もんの うち ${Q.done}もん せいかい"><i style="width:${Q.done / Q.total * 100}%"></i></div><b>${Q.done}/${Q.total}</b></div>${body}`;
  $('#quit').onclick = home; scrollTo(0, 0);
};
function ask() {
  const it = Q.list[0]; if (!it) return finishQuiz();
  Q.lock = false; Q.list.slice(0, 2).forEach(x => preload(x.c.code));
  if (Q.kind === 'r') return askRegion(it);
  const {c} = it, title = it.again ? 'もういちど！ どこの くに？' : 'どこの くにの こっき？';
  const hello = Q.hello; Q.hello = false;
  const picks = S.input === 'pick' || noVoice;
  if (picks) {
    const near = shuffle(COUNTRIES.filter(x => x !== c && x.region === c.region && x.level <= Math.max(S.level, c.level)));
    const more = shuffle(COUNTRIES.filter(x => x.region !== c.region && x.level <= S.level));
    frame(`<div class="stage"><h2>${title}</h2>${flag(c.code)}<div class="pick">${shuffle([c, ...[...near, ...more].slice(0, 3)]).map(x => `<button data-c="${x.code}">${both(x)}</button>`).join('')}</div>${S.input === 'voice' ? '<p class="tip">ここでは声の聞き取りが使えないため、選ぶ形で出しています。iPhoneはSafari、AndroidはChromeで開き、マイクを「許可」してください。</p>' : ''}</div>`);
    $$('[data-c]').forEach(b => b.onclick = () => result(b.dataset.c === c.code, b.dataset.c));
    say(it.again ? 's-again' : 's-which', title); return;
  }
  frame(`<div class="stage"><h2>${title}</h2>${flag(c.code)}
  <button class="mic" id="mic" aria-label="こえで こたえる"><svg viewBox="0 0 24 24"><path d="M12 15a4 4 0 0 0 4-4V5a4 4 0 0 0-8 0v6a4 4 0 0 0 4 4zm7-4a1 1 0 0 0-2 0 5 5 0 0 1-10 0 1 1 0 0 0-2 0 7 7 0 0 0 6 6.900V21H8v2h8v-2h-3v-3.100A7 7 0 0 0 19 11z"/></svg></button>
  <p class="say" id="say" aria-live="polite">あかい ボタンを おして いってね</p><button class="sub" id="skip">わからない</button></div>`);
  $('#skip').onclick = () => result(false, null);
  $('#mic').onclick = () => hear(it);
  if (hello || it.again) say(hello ? 's-hello' : 's-again', hello ? 'どこの くにの こっきかな？ あかい ボタンを おして、いってね' : 'もういちど。どこの くにかな？');
}
async function hear(it) {
  const mic = $('#mic'), line = $('#say'), q = Q;
  if (rec) return;
  mic.classList.add('on'); line.textContent = 'きいてるよ…';
  const {texts, err} = await listen(it.c.code, t => { line.textContent = `「${t}」`; });
  if (Q !== q || Q.lock || !mic.isConnected) return;
  mic.classList.remove('on');
  if (/not-allowed|service-not-allowed|audio-capture|language/.test(err)) { noVoice = true; return ask(); }
  if (err === 'network') { line.textContent = 'インターネットに つながっているか みてね'; return; }
  const j = texts.length ? judge(it.c.code, texts) : null;
  if (j === 'ok') return result(true);
  if (j) return result(false, j, texts[0]);
  const msg = 'もういちど いってみて';
  line.textContent = texts.length ? `「${texts[0]}」？ ${msg}` : msg;
  say(texts.length ? 's-pardon' : 's-silent', texts.length ? 'うーん、もういちど いってみて' : 'きこえなかったよ。もういちど いってみて');
}
function mark(it, ok) {
  const k = Q.kind + ':' + it.c.code;
  S.seen[k] = (S.seen[k] || 0) + 1;
  if (ok) {
    if (!it.again) { Q.first++; if (S.weak[k] && --S.weak[k] <= 0) delete S.weak[k]; }
    if (Q.kind === 'f' && !it.again) S.got[it.c.code] = 1;
    Q.done++; Q.list.shift();
  } else {
    S.weak[k] = 2; Q.missed.add(it.c.code); Q.list.shift();
    Q.list.splice(Math.min(3, Q.list.length), 0, {...it, again: true});  // 3問あとにもう一度
  }
  save();
}
function undoMiss(it) {               // 聞きまちがいだったとき、正解に直す
  const k = Q.kind + ':' + it.c.code;
  Q.list = Q.list.filter(x => x.c !== it.c); Q.done++;
  if (!it.again) { Q.missed.delete(it.c.code); Q.first++; if (it.was) S.weak[k] = it.was; else delete S.weak[k]; S.got[it.c.code] = 1; }
  save();
}
function result(ok, other, spoke) {
  if (Q.lock) return; Q.lock = true; stopRec();
  const it = Q.list[0], {c} = it, o = other && BY[other];
  it.was = S.weak[Q.kind + ':' + c.code]; mark(it, ok);
  const rg = R[c.region], same = o && o.region === c.region;
  frame(`<div class="stage done"><div class="ans ${ok ? 'good' : ''}"><p class="hd">${ok ? 'せいかい！' : 'ざんねん！'}</p>
  <p class="nm">${both(c)}</p><p class="rg" style="--c:var(--${c.region})">${rg}</p>${o && !ok ? `<p>${o.yomi}は ${Q.kind === 'r' && !same ? R[o.region] + 'だよ' : 'べつの こっきだよ'}</p>` : ''}</div>
  ${flag(c.code)}${map({code: c.code, region: c.region})}
  ${ok ? '' : '<p>あとで もういちど でるよ</p>'}<button class="next" id="next">つぎへ</button>
  ${!ok && spoke ? '<button class="sub" id="fix">ききまちがい（ほんとうは あっていた）</button>' : ''}</div>`);
  const q = Q, go = () => { if (Q === q && $('#next')) { hush(); ask(); } };
  $('#next').onclick = go;
  if ($('#fix')) $('#fix').onclick = () => { undoMiss(it); ding(); go(); };
  ok ? ding() : boo();
  const card = $('#next');
  setTimeout(async () => {
    if (!card.isConnected) return;
    await say(`${c.code}-${ok ? (Math.random() < .3 ? 'p' : 'o') : 'x'}`, ok ? `せいかい！ ${c.yomi}！` : `ざんねん。せいかいは、${c.yomi}。${rg}の くにだよ`);
    if (ok) setTimeout(() => card.isConnected && go(), 900);
  }, 450);
}
function askRegion(it) {
  const {c} = it, pre = it.again ? 'もういちど！ ' : '';
  if (it.type === 'A') {
    frame(`<div class="stage"><h2>${pre}${c.yomi}は どこの ちいき？</h2>${flag(c.code).replace('class="flag"', 'class="flag" style="width:min(56%,28vh)"')}${map({})}
    <div class="pick">${RK.map(k => `<button data-r="${k}" style="--c:var(--${k})">${R[k]}</button>`).join('')}</div></div>`);
    $$('.pick [data-r], .map [data-r]').forEach(b => b.onclick = () => b.dataset.r === c.region ? result(true) : regionMiss(b.dataset.r));
    say([...(it.again ? ['s-retry'] : []), `${c.code}-q`], `${pre}${c.yomi}は、どこの ちいきかな？`);
  } else {
    const others = shuffle(COUNTRIES.filter(x => x.region !== c.region && x.level <= S.level)).slice(0, 3);
    frame(`<div class="stage"><h2>${pre}${R[c.region]}の くには どれ？</h2><div class="pick">${shuffle([c, ...others]).map(x => `<button data-c="${x.code}">${flag(x.code)}${both(x)}</button>`).join('')}</div>${map({region: c.region})}</div>`);
    $$('[data-c]').forEach(b => b.onclick = () => result(b.dataset.c === c.code, b.dataset.c));
    say([...(it.again ? ['s-retry'] : []), `r-${c.region}-q`], `${pre}${R[c.region]}の くには どれかな？`);
  }
}
const regionMiss = () => result(false, null);
function finishQuiz() {
  const all = Q.first === Q.total, miss = [...Q.missed].map(k => BY[k]), {kind, first, total} = Q;
  app.innerHTML = `<div class="stage"><h1>${all ? 'ぜんぶ せいかい！' : 'よく がんばったね！'}</h1>
  <h2>${total}もんの うち ${first}もん、いっかいで せいかい</h2>${miss.length ? `<p>まちがえた くに（また でるよ）</p><div class="grid" style="width:100%">${miss.map(c => `<button data-s="${c.code}">${flag(c.code)}${both(c)}</button>`).join('')}</div>` : map({})}
  <button class="next" id="more">もういっかい</button><button id="end" style="width:100%">さいしょに もどる</button></div>`;
  $$('[data-s]').forEach(b => b.onclick = () => say([`${b.dataset.s}-n`, `r-${BY[b.dataset.s].region}`], `${BY[b.dataset.s].yomi}。${R[BY[b.dataset.s].region]}`));
  $('#more').onclick = () => start(kind, choose(kind)); $('#end').onclick = home;
  tone([[523, 0, .2], [659, .15, .2], [784, .3, .2], [1047, .45, .6]]);
  setTimeout(() => $('#more') && say(all ? 's-perfect' : 's-good', all ? 'すごい！ ぜんぶ せいかい！' : 'よく がんばったね！'), 1000); scrollTo(0, 0);
}

/* ---- ずかん ---- */
function book() {
  let r = S.region === 'all' ? 'asia' : S.region;
  const draw = () => {
    const list = COUNTRIES.filter(c => c.region === r), got = list.filter(c => S.got[c.code]).length;
    app.innerHTML = `<div class="top"><button id="quit">もどる</button><h2>${R[r]}の くに</h2></div>
    <div class="row">${RK.map(k => `<button data-r="${k}" style="--c:var(--${k})" aria-pressed="${k === r}">${R[k]}</button>`).join('')}</div>
    <div class="look"><div id="m">${map({region: r})}</div><p id="n">こっきを おすと なまえを いうよ。おぼえた ${got}/${list.length}</p></div>
    <div class="grid">${list.map(c => `<button data-s="${c.code}" class="${S.got[c.code] ? 'got' : ''}">${flag(c.code).replace('<img', '<img loading="lazy"')}<span>${both(c)}</span></button>`).join('')}</div>`;
    $('#quit').onclick = home;
    $$('.row [data-r]').forEach(b => b.onclick = () => { r = b.dataset.r; draw(); say(`r-${r}`, R[r]); });
    $$('[data-s]').forEach(b => b.onclick = () => { const c = BY[b.dataset.s]; $('#m').innerHTML = map({region: r, code: c.code}); $('#n').innerHTML = `<b>${c.yomi}</b>（${R[r]}）`; say(`${c.code}-n`, c.yomi); });
  };
  draw(); scrollTo(0, 0);
}
window.KOKKI = {judge, norm, WORDS, early};   // 動作確認用
home();
}
