/* =====================================================================
   kb.js — ナレッジ（掲示板・申し送り・マニュアル・OCフローを探す／AIでまとめる／写真を文字にする）
   2026-12-06。設計の正本は CLAUDE.md の「ナレッジ（kb.js）」節。

   - index.html の後で、ナレッジ画面を初めて開いたときだけ読み込まれる（kbLoad）。
     index.html のグローバル（D, _boardData, escH, toast, fbDB, currentUser, …）をそのまま使う。
   - Node（.github/scripts/kb-test.mjs・tools/kb-eval.mjs）からも vm で読み込むので、
     読み込んだだけでは DOM にも Firebase にも触らない。画面に触るのは関数の中だけ。
   - 外へ出るのは AI を使うときだけ。送る前に端末の中で職員名・医師名・電話番号を伏せる（kbMask）。
   ===================================================================== */

/* ---------- 設定 ---------- */
var KB_TF_URL = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js';
var KB_MODEL = 'ruri-v3-30m';         /* models/ruri-v3-30m/ に同梱（名古屋大の日本語の文の意味を数値にするモデル） */
var KB_VEC_VER = 'r3q1';              /* 数値化のやり方を変えたら上げる（保存済みの数値を作り直させる） */
var KB_AI_URL = 'https://cenote-kb.cenote-kb-lbgo7.workers.dev';   /* AIの受付（worker/。Cloudflare Workers）。空にするとAIの部分を出さない */
var KB_SEM_MARGIN = 0.12;   /* 意味の近さ：一番近いものからこれ以上離れたら候補から外す */
/* 重みは tools/kb-eval.mjs（20問＋言い換え6問）で決めた（2026-12-06）。変えたら測り直す */
var KB_SEM_W = 2;     /* 意味の近さの重み（文字の一致を1として） */
var KB_REC_W = 0.15;  /* 新しさの重み（今日の記録は最大でこれだけ上乗せ） */
var KB_RRF_K = 20;   /* 順位を混ぜるときのならし（小さいほど上位を重く見る） */
var KB_SHOW = 5;
var KB_REC_SHOW = 10;                  /* 連絡表の記録を一度に何日出すか */                      /* 根拠を何件見せるか */
var KB_AI_N = 8;                      /* AIに何件渡すか */
var KB_STALE_DAYS = 365;              /* これより古い投稿に⚠ */
var KB_EMB_CHARS = 800;               /* 1件を数値にするときの文字数の上限 */
/* 言い換えの表（どれか1つが質問にあれば、ほかの語でも探す）。小さく保つ：増やしすぎると関係ない投稿まで拾う */
var KB_SYN = [
  ['透析', 'hd'], ['hugo', 'ヒューゴ'], ['オンコール', 'oc'], ['人工呼吸器', '呼吸器'],
  ['ペースメーカー', 'pm'], ['カテ', 'カテーテル'], ['シャント', 'va', 'バスキュラーアクセス'],
  ['ivus', 'アイバス'], ['act', 'ヘモクロン'], ['psg', '睡眠検査'], ['6mw', '6分間歩行'],
  ['nppv', 'niv'], ['hot', '在宅酸素'], ['bi', 'バイオロジカルインジケータ'], ['dfpp', '二重濾過']
];
var KB_KIND = {
  board:  { n: '掲示板',       w: 1,    ic: 'speakerphone' },
  memo:   { n: '申し送り',     w: 0.75, ic: 'message-2' },
  hdmemo: { n: '申し送り(HD)', w: 0.75, ic: 'message-2' },
  manual: { n: 'マニュアル',   w: 1,    ic: 'book' },
  ocflow: { n: 'OCフロー',     w: 1,    ic: 'phone-call' }
};

/* ---------- 文字の下ごしらえ ---------- */
function kbNorm(s) {
  s = String(s == null ? '' : s);
  try { s = s.normalize('NFKC'); } catch (e) {}
  return s.toLowerCase();
}
var KB_CJK_RE = /[぀-ヿ㐀-鿿豈-﫿々〆ヵヶー]/;
/* 2字区切り：かな・漢字の続きは2文字ずつ、英数字は1語ずつ（BI・DFPP・hugo・10mmhg）。日本語は空白で区切られないため */
function kbTokens(s) {
  s = kbNorm(s);
  var out = [], run = '', word = '';
  function flushRun() {
    if (run.length === 1) out.push(run);
    else for (var i = 0; i < run.length - 1; i++) out.push(run.substr(i, 2));
    run = '';
  }
  function flushWord() { if (word) out.push(word); word = ''; }
  for (var i = 0; i < s.length; i++) {
    var c = s.charAt(i);
    if (/[a-z0-9]/.test(c)) { flushRun(); word += c; }
    else if (KB_CJK_RE.test(c)) { flushWord(); run += c; }
    else { flushRun(); flushWord(); }
  }
  flushRun(); flushWord();
  return out;
}
/* 質問から作る語。ひらがなだけの2文字（って・とき・する…）は質問の言い回しなので捨てる */
function kbQueryTokens(q) {
  var qn = kbNorm(q), w = {};
  kbTokens(q).forEach(function(t) {
    if (t.length === 2 && /^[぀-ゟ]{2}$/.test(t)) return;
    w[t] = 1;
  });
  KB_SYN.forEach(function(g) {
    var hit = g.some(function(x) { return qn.indexOf(kbNorm(x)) !== -1; });
    if (!hit) return;
    g.forEach(function(x) { kbTokens(x).forEach(function(t) { if (!w[t]) w[t] = 0.6; }); });
  });
  return w;
}
function kbArr(v) {
  if (!v) return [];
  if (Array.isArray(v)) return v;
  if (typeof v === 'object') return Object.keys(v).map(function(k) { return v[k]; });
  return [];
}
function kbDs(ts) {
  if (!ts) return '';
  var d = new Date(ts);
  return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
}
function kbSafeKey(s) { return String(s).replace(/[.#$\[\]\/]/g, '_').slice(0, 100); }
function kbHash(s) { /* FNV-1a 32bit。中身が変わったかを見るだけ */
  var h = 0x811c9dc5;
  for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0; }
  return ('0000000' + h.toString(16)).slice(-8);
}

/* ---------- 文書を集める ---------- */
/* D（連絡表など）と掲示板と写真の書き起こしから、探す対象の一覧を作る。読むだけで書き換えない */
function kbCollect(Dx, board, imgs) {
  var docs = [];
  Dx = Dx || {}; board = board || {}; imgs = imgs || {};
  Object.keys(board).forEach(function(id) {
    var p = board[id]; if (!p || typeof p !== 'object') return;
    var parts = [p.text || ''];
    if (p.note) parts.push('追記：' + p.note);
    kbArr(p.replies).forEach(function(r) { if (r && r.text) parts.push(r.text); });
    var cat = '';
    try { cat = (typeof boardCatName === 'function' && typeof boardCatOf === 'function') ? boardCatName(boardCatOf(p)) : ''; } catch (e) {}
    docs.push({
      key: 'b_' + kbSafeKey(id), kind: 'board', id: id, ts: p.ts || 0, ds: kbDs(p.ts), cat: cat || '',
      title: p.title || '', text: parts.filter(Boolean).join('\n'),
      nimg: kbArr(p.media).filter(Boolean).length, img: (imgs[id] && imgs[id].t) || '',
      resolved: !!p.resolved
    });
  });
  var pages = Dx.pages || {};
  Object.keys(pages).forEach(function(ds) {
    var pg = pages[ds]; if (!pg) return;
    [['memos', 'memo', 'c'], ['hdMemos', 'hdmemo', 'h']].forEach(function(th) {
      kbArr(pg[th[0]]).forEach(function(m) {
        if (!m || !m.text) return;
        var mkey = String(m.ts || 0) + '_' + String(m.uid || '');
        var parts = [m.text];
        kbArr(m.replies).forEach(function(r) { if (r && r.text) parts.push(r.text); });
        docs.push({
          key: 'm_' + th[2] + '_' + kbSafeKey(mkey), kind: th[1], ts: m.ts || Date.parse(ds) || 0, ds: ds,
          cat: th[2] === 'h' ? 'HD' : 'CE', title: '', text: parts.join('\n'),
          mkey: mkey, thread: th[0], done: !!m.done
        });
      });
    });
  });
  /* マニュアルのキーは使えない文字を _ に置き換えてあるので、題名は業務マスタの元の書き方で出す */
  var man = Dx.manual || {}, tnm = {};
  [Dx.dly, Dx.hdDly].concat(Object.values(Dx.wd || {}), Object.values(Dx.hdWd || {})).forEach(function(a) {
    kbArr(a).forEach(function(it) { var x = it && typeof it === 'object' ? it.t : it; if (x) tnm[String(x).replace(/[.#$\[\]\/]/g, '_')] = String(x); });
  });
  Object.keys(man).forEach(function(n) {
    var v = man[n]; var t = v && typeof v === 'object' ? v.text : '';
    if (!t || !String(t).trim()) return;
    docs.push({ key: 'u_' + kbSafeKey(n), kind: 'manual', ts: 0, ds: '', cat: '業務マニュアル', title: tnm[n] || n, text: String(t), task: tnm[n] || n });
  });
  if (Dx.ocFlow && String(Dx.ocFlow).trim()) {
    docs.push({ key: 'o_flow', kind: 'ocflow', ts: 0, ds: '', cat: 'OC', title: 'OC対応フローチャート', text: String(Dx.ocFlow) });
  }
  docs.forEach(function(d) {
    d._emb = kbEmbText(d);
    d._h = kbHash(KB_VEC_VER + '|' + d._emb);
  });
  return docs;
}
function kbEmbText(d) {
  var s = (d.title ? d.title + '\n' : '') + d.text + (d.img ? '\n' + d.img : '');
  return s.slice(0, KB_EMB_CHARS);
}

/* ---------- 2字区切りの索引と点数（BM25：語が珍しいほど・たくさん出るほど高い） ---------- */
function kbIndex(docs) {
  var df = {}, tot = 0;
  docs.forEach(function(d) {
    var tf = {};
    var toks = kbTokens(d.title).concat(kbTokens(d.title), kbTokens(d.text), kbTokens(d.img || '')); /* 見出しは2倍に数える */
    toks.forEach(function(t) { tf[t] = (tf[t] || 0) + 1; });
    d._tf = tf; d._len = toks.length || 1;
    /* 重複の判定は見出しと本文だけで行う（写真の文字が付いた方だけ別物に見えないように） */
    var bt = {}; kbTokens(d.title + '\n' + d.text).forEach(function(t) { bt[t] = 1; });
    d._set = Object.keys(bt);
    d._dfSet = Object.keys(tf);
    tot += d._len;
    d._dfSet.forEach(function(t) { df[t] = (df[t] || 0) + 1; });
  });
  return { docs: docs, df: df, N: docs.length, avg: docs.length ? tot / docs.length : 1, corpus: null };
}
function kbIdf(ix, t) { var n = ix.df[t] || 0; return Math.log(1 + (ix.N - n + 0.5) / (n + 0.5)); }
function kbBM25(ix, qw) {
  var k1 = 1.2, b = 0.75, out = new Array(ix.N), keys = Object.keys(qw);
  for (var i = 0; i < ix.N; i++) {
    var d = ix.docs[i], s = 0;
    for (var j = 0; j < keys.length; j++) {
      var t = keys[j], f = d._tf[t];
      if (!f) continue;
      s += qw[t] * kbIdf(ix, t) * (f * (k1 + 1)) / (f + k1 * (1 - b + b * d._len / ix.avg));
    }
    out[i] = s;
  }
  return out;
}
/* 質問の中の、どの記録にも出てこない言葉（例：CHDF）。「この言葉の記録はありません」と正直に出すため */
function kbMissingTerms(ix, q) {
  if (!ix.corpus) ix.corpus = ix.docs.map(function(d) { return kbNorm(d.title + '\n' + d.text + '\n' + (d.img || '')); }).join('\n');
  var qn = kbNorm(q), out = [];
  var m = qn.match(/[a-z][a-z0-9]{1,}|[ァ-ヶー]{3,}|[一-龥々]{2,}/g) || [];
  m.forEach(function(w) {
    if (out.indexOf(w) !== -1) return;
    if (/^何/.test(w) || /^(ml|mmhg|cm|mm|kg)$/.test(w)) return;   /* 「何度」「何時間」などの問いの言葉と単位は数えない */
    if (ix.corpus.indexOf(w) !== -1) return;
    /* 言い換え表の仲間（在宅酸素→HOT など）が記録にあれば「無い」とは言わない */
    var syn = KB_SYN.filter(function(g) { return g.indexOf(w) !== -1; })[0];
    if (syn && syn.some(function(x) {
      /* 部分一致ではなく索引の語で見る（「bi」「va」のような短い語が別の言葉の一部に当たらないように） */
      var ts = kbTokens(x); return ts.length > 0 && ts.every(function(t) { return ix.df[t]; });
    })) return;
    out.push(w);
  });
  return out;
}

/* ---------- 数値（意味）の保存形：int8 に縮めて base64 ---------- */
function kbQuant(vec) {
  var s = 0, i;
  for (i = 0; i < vec.length; i++) if (Math.abs(vec[i]) > s) s = Math.abs(vec[i]);
  if (!s) s = 1;
  var bin = '';
  for (i = 0; i < vec.length; i++) { var q = Math.round(vec[i] / s * 127); bin += String.fromCharCode(q & 255); }
  return { s: Math.round(s * 1e6) / 1e6, v: btoa(bin) };
}
function kbDequant(o) {
  var bin = atob(o.v), out = new Float32Array(bin.length), n = 0, i;
  for (i = 0; i < bin.length; i++) { var q = bin.charCodeAt(i); if (q > 127) q -= 256; out[i] = q / 127 * o.s; n += out[i] * out[i]; }
  n = Math.sqrt(n) || 1;
  for (i = 0; i < out.length; i++) out[i] /= n;
  return out;
}
function kbDot(a, b) { var s = 0; for (var i = 0; i < a.length && i < b.length; i++) s += a[i] * b[i]; return s; }

/* ---------- 並べる ---------- */
/* 2つの順位（文字の一致・意味の近さ）を RRF で混ぜ、記録の種類・新しさで少し重みを付ける。
   vecs：{文書キー: {h, f:Float32Array}}。qv：質問の数値（無ければ文字の一致だけ） */
function kbRank(ix, q, qv, vecs, now) {
  now = now || Date.now();
  var qw = kbQueryTokens(q), bm = kbBM25(ix, qw), i;
  var bmList = [];
  for (i = 0; i < ix.N; i++) if (bm[i] > 0) bmList.push(i);
  bmList.sort(function(a, b) { return bm[b] - bm[a]; });
  var semList = [], sem = {}, semAll = [];
  if (qv && vecs) {
    for (i = 0; i < ix.N; i++) {
      var d = ix.docs[i], v = vecs[d.key];
      if (!v || v.h !== d._h || !v.f) continue;
      sem[i] = kbDot(qv, v.f); semAll.push(sem[i]); semList.push(i);
    }
    semList.sort(function(a, b) { return sem[b] - sem[a]; });
    /* 一番近いものから大きく離れたものは意味の候補に入れない（順位だけで混ぜると、遠いものまで同じ重さになる） */
    var semTop = semList.length ? sem[semList[0]] : 0;
    semList = semList.filter(function(i) { return sem[i] >= semTop - KB_SEM_MARGIN; }).slice(0, 60);
  }
  var score = {}, K = KB_RRF_K;
  bmList.slice(0, 60).forEach(function(i, r) { score[i] = (score[i] || 0) + 1 / (K + r + 1); });
  semList.forEach(function(i, r) { score[i] = (score[i] || 0) + KB_SEM_W / (K + r + 1); });
  var out = Object.keys(score).map(function(k) {
    var i = +k, d = ix.docs[i], kw = (KB_KIND[d.kind] || {}).w || 1;
    if ((d.kind === 'memo' || d.kind === 'hdmemo') && d.text.length < 15) kw *= 0.6;
    var rec = d.ts ? 1 + KB_REC_W * Math.exp(-Math.max(0, now - d.ts) / 864e5 / 180) : 1.15;
    return { i: i, doc: d, score: score[i] * kw * rec, bm: bm[i] || 0, sem: sem[i] == null ? null : sem[i] };
  });
  out.sort(function(a, b) { return b.score - a.score; });
  /* 根拠が足りるかの目安：意味の近さが全体の中でどれだけ飛び抜けているか（z）と、文字の一致の強さ */
  var semZ = null;
  /* 混ぜ方（重み）に左右されないよう、意味は意味だけの1位、文字は文字だけの1位で測る */
  if (semAll.length > 5 && semList.length) {
    var mean = semAll.reduce(function(s, x) { return s + x; }, 0) / semAll.length;
    var sd = Math.sqrt(semAll.reduce(function(s, x) { return s + (x - mean) * (x - mean); }, 0) / semAll.length) || 1;
    semZ = (sem[semList[0]] - mean) / sd;
  }
  var qMax = Object.keys(qw).reduce(function(s, t) { return s + qw[t] * kbIdf(ix, t); }, 0) || 1;
  var bmCover = bmList.length ? Math.min(1, bm[bmList[0]] / (qMax * 2.2)) : 0;
  return { hits: kbDedup(out), semZ: semZ, bmCover: bmCover, missing: kbMissingTerms(ix, q), qw: qw };
}
/* 本文がほとんど同じもの（Excel取り込みと投稿し直しなど）は1件にまとめ、新しい方を残す */
function kbDedup(list) {
  var kept = [];
  for (var a = 0; a < list.length && kept.length < 40; a++) {
    var h = list[a], dupOf = -1;
    for (var k = 0; k < kept.length; k++) {
      if (kbJaccard(kept[k].doc, h.doc) > 0.6) { dupOf = k; break; }
    }
    if (dupOf === -1) { h.dups = []; kept.push(h); continue; }
    var base = kept[dupOf];
    if ((h.doc.ts || 0) > (base.doc.ts || 0)) { h.dups = base.dups.concat([base.doc]); h.score = base.score; kept[dupOf] = h; }
    else base.dups.push(h.doc);
  }
  return kept;
}
function kbJaccard(a, b) {
  if (!a._set || !b._set) return 0;
  var small = a._set.length < b._set.length ? a : b, big = small === a ? b : a, inter = 0;
  var bigSet = {}; big._set.forEach(function(t) { bigSet[t] = 1; });
  for (var i = 0; i < small._set.length; i++) if (bigSet[small._set[i]]) inter++;
  return inter / (a._set.length + b._set.length - inter || 1);
}
/* 根拠が足りないか。意味検索がある：飛び抜けておらず文字の一致も弱い。意味検索がない：文字の一致が弱い */
function kbWeak(r) {
  if (!r.hits.length) return true;
  /* 目安にすぎない（2026-12-06 の評価：正解のある24問は 意味z 2.82〜6.37、記録の無い「停電の透析室」は z 3.78 で
     数値だけでは見分けられない）。ここで止めるのは明らかに遠いものだけにし、「記録なし」の判断は AI の答え（none）に任せる。
     しきい値を上げると正解のある問いまで「ぴったりの記録なし」と出るので上げないこと */
  if (r.semZ != null) return r.semZ < 2.7 && r.bmCover < 0.2;
  return r.bmCover < 0.08;
}

/* ---------- 抜き出し（質問に近い文を強調） ---------- */
function kbSnippet(d, q, maxLen) {
  maxLen = maxLen || 160;
  var full = (d.text || '') + (d.img ? '\n［写真の文字］' + d.img : '');
  var sents = full.replace(/([。！？!?])/g, '$1\n').split('\n').map( /* 後読み(?<=)は古いiPhoneで読み込み自体が失敗するので使わない */function(s) { return s.trim(); }).filter(Boolean);
  if (!sents.length) return '';
  var qw = kbQueryTokens(q);
  var scored = sents.map(function(s, i) {
    var sc = 0; kbTokens(s).forEach(function(t) { if (qw[t]) sc += qw[t]; });
    return { i: i, s: s, sc: sc };
  });
  var best = scored.slice().sort(function(a, b) { return b.sc - a.sc || a.i - b.i; }).slice(0, 2);
  if (!best[0].sc) best = scored.slice(0, 1);
  best.sort(function(a, b) { return a.i - b.i; });
  var txt = best.map(function(x) { return x.s; }).join(' … ');
  if (txt.length > maxLen) txt = txt.slice(0, maxLen) + '…';
  return kbMark(txt, q);
}
/* 質問と同じ2文字以上の続きに <mark> を付ける（escH 済みの HTML を返す） */
function kbMark(txt, q) {
  var qn = kbNorm(q).replace(/\s+/g, ''), chars = Array.from(txt), norm = chars.map(function(c) { return kbNorm(c); });
  var mark = new Array(chars.length);
  for (var i = 0; i < chars.length; i++) {
    var j = i, acc = '';
    while (j < chars.length && qn.indexOf(acc + norm[j]) !== -1 && /\S/.test(norm[j])) { acc += norm[j]; j++; }
    if (j - i >= 2) {
      /* 端のひらがなは外す（「のス」のような半端な一致に印を付けない） */
      var s0 = i, e0 = j;
      while (s0 < e0 && /[぀-ゟ]/.test(norm[s0])) s0++;
      while (e0 > s0 && /[぀-ゟ]/.test(norm[e0 - 1])) e0--;
      if (e0 - s0 >= 2) for (var k = s0; k < e0; k++) mark[k] = true;
      i = j - 1;
    }
  }
  var out = '', on = false;
  for (var x = 0; x < chars.length; x++) {
    if (mark[x] && !on) { out += '<mark>'; on = true; }
    if (!mark[x] && on) { out += '</mark>'; on = false; }
    out += kbEsc(chars[x]);
  }
  if (on) out += '</mark>';
  return out;
}
function kbEsc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }

/* ---------- 伏せ字（AIへ送る前に、端末の中で） ---------- */
var KB_PH = { p: '人物', d: '医師', n: '番号' };
var KB_NOT_NAME = ['患者', '看護師', '皆', '業者', 'メーカー', 'エイド', 'ナース', '事務', '担当', '技士', '本院', '分院', '病棟', '外来',
  '受付', '各自', 'お客', '主治', '当番', '研修', '新人', 'リーダー', 'マネージャー', '先方', '相手', '業務', '透析', '部長', '課長', '師長', '医',
  '技師', '医療', '工学', '責任者', '方', 'お子', '家族', 'ドクター', 'スタッフ', '皆様', '利用者', '係'];
function kbMaskCtx(names) {
  var list = [];
  (names || []).forEach(function(n) {
    n = String(n || '').trim(); if (!n) return;
    list.push(n); var ns = n.replace(/[\s　]+/g, '');
    if (ns !== n) list.push(ns);
    var sur = n.split(/[\s　]+/)[0];
    if (sur && sur !== n && sur.length >= 2) list.push(sur);
  });
  list = list.filter(function(x, i) { return x.length >= 2 && list.indexOf(x) === i; }).sort(function(a, b) { return b.length - a.length; });
  return { names: list, fw: {}, bw: {}, n: {} };
}
function kbPh(ctx, orig, type) {
  var k = type + '|' + orig;
  if (!ctx.fw[k]) { ctx.n[type] = (ctx.n[type] || 0) + 1; var ph = '［' + KB_PH[type] + ctx.n[type] + '］'; ctx.fw[k] = ph; ctx.bw[ph] = orig; }
  return ctx.fw[k];
}
function kbIsRole(name) {
  for (var i = 0; i < KB_NOT_NAME.length; i++) { var w = KB_NOT_NAME[i]; if (name === w || name.slice(-w.length) === w) return true; }
  return false;
}
function kbEscRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
function kbMask(ctx, s) {
  s = String(s || '');
  /* 1. パスワード・暗証番号らしき数字 */
  s = s.replace(/(パスワード|PW|ＰＷ|ｐｗ|pw|パス)([^0-9０-９\n]{0,8})([0-9０-９]{3,})/g, function(m, a, b, c) { return a + b + kbPh(ctx, c, 'n'); });
  s = s.replace(/\[([0-9]{4,})\]/g, function(m, c) { return '[' + kbPh(ctx, c, 'n') + ']'; });
  /* 2. 電話番号 */
  s = s.replace(/0\d{1,4}-\d{1,4}-\d{3,4}/g, function(m) { return kbPh(ctx, m, 'n'); });
  s = s.replace(/(^|[^0-9])(0[5789]0\d{8})(?![0-9])/g, function(m, a, c) { return a + kbPh(ctx, c, 'n'); });
  s = s.replace(/(内線|PHS|ＰＨＳ|TEL|Tel|tel|電話|受付|☎)([\s:：]*)([0-9０-９]{3,5})(?![0-9０-９])/g, function(m, a, b, c) { return a + b + kbPh(ctx, c, 'n'); });
  /* 3. 名簿にある名前（長い順） */
  ctx.names.forEach(function(n) {
    if (s.indexOf(n) === -1) return;
    s = s.replace(new RegExp(kbEscRe(n), 'g'), function(m) { return kbPh(ctx, m, 'p'); });
  });
  /* 4. 医師 */
  s = s.replace(/(Dr\.?|ＤＲ|ドクター)(\s?)([一-龥々ァ-ヶー]{1,5})/g, function(m, a, b, c) { return kbIsRole(c) ? m : a + b + kbPh(ctx, c, 'd'); });
  s = s.replace(/([一-龥々]{1,4})(先生|医師)/g, function(m, a, b) { return kbIsRole(a) ? m : kbPh(ctx, a, 'd') + b; });
  /* 5. 敬称の付いた名前（さん・くん・師長…） */
  s = s.replace(/([一-龥々ァ-ヶーA-Za-z]{1,6})(さん|くん|君|ちゃん|師長|課長|主任|係長|技師長|副部長|部長|科長)/g, function(m, a, b) {
    return kbIsRole(a) ? m : kbPh(ctx, a, 'p') + b;
  });
  /* 6. @で呼ばれた名前 */
  s = s.replace(/@([^\s@、。,，]{1,10})(?:([ 　])([^\s@、。,，]{1,10}))?/g, function(m) { return '@' + kbPh(ctx, m.slice(1), 'p'); });
  /* 7. 名前の直後の内線（〇〇師長6101 など） */
  s = s.replace(/(］(?:さん|くん|師長|課長|主任|部長)?)(\s*)([0-9０-９]{4,5})(?![0-9０-９])/g, function(m, a, b, c) { return a + b + kbPh(ctx, c, 'n'); });
  return s;
}
function kbUnmask(ctx, s) {
  return String(s || '').replace(/［(人物|医師|番号)\d+］/g, function(m) { return Object.prototype.hasOwnProperty.call(ctx.bw, m) ? ctx.bw[m] : m; });
}
/* 名簿：職員・メーカー担当者。D の形が崩れていても落ちないように */
function kbNamesFrom(Dx) {
  var out = [];
  kbArr(Dx && Dx.stf).forEach(function(n) { if (typeof n === 'string') out.push(n); });
  try { kbArr(Dx && Dx.makers && Dx.makers.list).forEach(function(r) { if (r && r.person) out.push(String(r.person)); }); } catch (e) {}
  return out;
}

/* ---------- AIに渡す形（worker/src/ask.js と同じ約束） ---------- */
/* phiBad(text)：真なら患者情報の疑いありとして、その根拠の本文は送らない（番号は保つ＝引用の番号がずれないように） */
function kbAskPayload(q, hits, ctx, phiBad) {
  var docs = hits.slice(0, KB_AI_N).map(function(h, i) {
    var d = h.doc;
    var body = (d.title ? '見出し：' + d.title + '\n' : '') + d.text + (d.img ? '\n［写真の文字］' + d.img : '');
    var text = kbMask(ctx, body).slice(0, 1400);
    if (phiBad && phiBad(text)) text = '（患者情報の疑いがあるため、この記録の本文は送っていません）';
    return { n: i + 1, ds: d.ds || '', kind: (KB_KIND[d.kind] || {}).n || '', cat: d.cat || '', text: text };
  });
  return { q: kbMask(ctx, q).slice(0, 300), docs: docs };
}
/* AIの返事を確かめる：引用の番号が渡した範囲にあるか。番号の無い答えは使わない */
function kbCheckAnswer(res, n) {
  if (!res || typeof res.answer !== 'string') return null;
  var cites = kbArr(res.cites).map(function(x) { return parseInt(x, 10); }).filter(function(x) { return x >= 1 && x <= n; });
  var inText = (res.answer.match(/\[(\d+)\]/g) || []).map(function(x) { return parseInt(x.slice(1), 10); });
  var bad = inText.filter(function(x) { return x < 1 || x > n; });
  if (bad.length) return null;
  if (res.none) return { answer: res.answer, cites: cites, none: true };
  if (!cites.length && !inText.length) return null;
  return { answer: res.answer, cites: cites.length ? cites : inText, none: false };
}

/* =====================================================================
   道具（AIが「何を調べるか」を決め、端末がここで調べる。/agent）
   名前は worker/src/ask.js の AGENT_TOOLS と同じ（試験で照合する）。
   D と index.html の関数（opsItemsOf など）を読むだけで書き換えない。
   結果は「画面に出す元の値（raw）」のまま返し、AIへ送る前に kbAgMask で伏せ字にする。
   ===================================================================== */
var KB_AGENT_STEPS = 6;      /* AIの手の数の上限（最後の1手は答えだけ許す） */
var KB_AGENT_DOCS = 5;       /* 探す道具が返す記録の数 */
var KB_WD = '日月火水木金土';
function kbPad(n) { return ('0' + n).slice(-2); }
function kbYmdOf(d) { return d.getFullYear() + '-' + kbPad(d.getMonth() + 1) + '-' + kbPad(d.getDate()); }
function kbIsYmd(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && !isNaN(Date.parse(s)); }
function kbWdOf(ds) { return KB_WD[new Date(ds + 'T00:00:00').getDay()]; }
/* 期間を確かめる：無ければ今月、逆なら入れ替え、長すぎれば終わりから3年に縮める */
function kbRange(a, now) {
  now = now || new Date();
  var f = kbIsYmd(a && a.from) ? a.from : '', t = kbIsYmd(a && a.to) ? a.to : '';
  if (!f && !t) { f = now.getFullYear() + '-' + kbPad(now.getMonth() + 1) + '-01'; t = kbYmdOf(new Date(now.getFullYear(), now.getMonth() + 1, 0)); }
  if (!f) f = t; if (!t) t = f;
  if (f > t) { var x = f; f = t; t = x; }
  var min = kbYmdOf(new Date(Date.parse(t + 'T00:00:00') - 1100 * 864e5));
  if (f < min) f = min;
  return { from: f, to: t };
}
function kbPagesIn(Dx, r) {
  return Object.keys((Dx && Dx.pages) || {}).filter(function(ds) { return kbIsYmd(ds) && ds >= r.from && ds <= r.to; }).sort();
}
function kbHas(hay, needle) { return !needle || kbNorm(hay).indexOf(kbNorm(needle)) !== -1; }
function kbGroupKey(ds, by) {
  if (by === 'month') return ds.slice(0, 7);
  if (by === 'weekday') return kbWdOf(ds) + '曜';
  if (by === 'day') return ds;
  return '';
}
/* 分けて数える箱：add(キー, 件数, 所要分) → out() で多い順（月・日は日付順） */
function kbTally(by) {
  var m = {};
  return {
    add: function(k, n, min) {
      if (!m[k]) m[k] = { key: k, n: 0, ms: 0, mn: 0 };
      m[k].n += (n == null ? 1 : n);
      if (min != null) { m[k].ms += min; m[k].mn++; }
    },
    out: function(max) {
      var arr = Object.keys(m).map(function(k) {
        var g = m[k], o = { key: g.key, n: g.n };
        if (g.mn) o.avg_min = Math.round(g.ms / g.mn);
        return o;
      });
      if (by === 'month' || by === 'day') arr.sort(function(a, b) { return a.key < b.key ? -1 : 1; });
      else if (by === 'weekday') arr.sort(function(a, b) { return '月火水木金土日'.indexOf(a.key[0]) - '月火水木金土日'.indexOf(b.key[0]); });
      else arr.sort(function(a, b) { return b.n - a.n || (a.key < b.key ? -1 : 1); });
      return arr.slice(0, max || 40);
    }
  };
}
function kbHmMin(s) { var m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '')); return m ? (+m[1]) * 60 + (+m[2]) : null; }

/* オペ・カテを数える */
function kbToolCountCases(a, Dx) {
  var r = kbRange(a), by = a.group_by || 'none', kinds = a.kind === 'ope' ? ['ope'] : a.kind === 'cath' ? ['cath'] : ['ope', 'cath'];
  var T = kbTally(by), total = 0, cx = 0, ms = 0, mn = 0, up = 0, dd = {}, today = kbYmdOf(new Date()), days = kbPagesIn(Dx, r);
  days.forEach(function(ds) {
    var pg = Dx.pages[ds];
    kinds.forEach(function(k) {
      opsItemsOf(pg, k).forEach(function(it) {
        if (!opsItemFilled(it)) return;
        dd[ds] = 1;
        if (a.robot && !opsItemIsRobot(it)) return;
        if (a.lap && !opsItemIsLap(it)) return;
        if (a.emergency && !it.emergency) return;
        if (a.scope && !opsItemScopeReq(it)) return;
        if (!kbHas(opsItemDept(it), a.dept)) return;
        if (!kbHas(opsItemCat(it) + ' ' + opsItemName(it), a.procedure)) return;
        var staff = opsItemStaff(it);
        if (a.staff && staff.indexOf(a.staff) === -1) return;
        if (it.cancelled) { cx++; return; }
        total++; if (ds > today) up++;
        var st = opsItemStartMin(it), en = it.endTime != null ? it.endTime : null;
        var dur = (st != null && en != null && en >= st) ? en - st : null;
        if (dur != null) { ms += dur; mn++; }
        if (by === 'none') return;
        var keys = by === 'dept' ? [opsItemDept(it) || '（科なし）']
          : by === 'procedure' ? [(opsItemCat(it) ? opsItemCat(it) + ' / ' : '') + (opsItemName(it) || '（術式なし）')]
          : by === 'staff' ? (staff.length ? staff : ['（担当者なし）'])
          : [kbGroupKey(ds, by)];
        keys.forEach(function(x) { T.add(x, 1, dur); });
      });
    });
  });
  var o = { period: r.from + '〜' + r.to, kind: a.kind === 'ope' ? 'オペ' : a.kind === 'cath' ? 'カテ' : 'オペとカテ', total: total, cancelled: cx, days_with_records: days.length, days_with_data: Object.keys(dd).length };
  if (mn) o.avg_min = Math.round(ms / mn);
  if (up) o.upcoming = up;   /* 明日以降の日の分（予定として入っている症例） */
  if (by !== 'none') { o.group_by = by; o.groups = T.out(); if (by === 'staff') o.note = '担当者別は、1件に複数人いるとそれぞれに数える'; }
  return o;
}
/* オペ・カテ以外を数える */
function kbToolCountWork(a, Dx) {
  var r = kbRange(a), by = a.group_by || 'none', T = kbTally(by), total = 0, days = kbPagesIn(Dx, r), o = {};
  var key = function(ds, typ, who) { return by === 'type' ? typ : by === 'staff' ? who : kbGroupKey(ds, by); };
  if (a.kind === 'oc') {
    var ms = 0, mn = 0, onc = 0;
    days.forEach(function(ds) {
      var od = Dx.pages[ds].ocData;
      if (!od || !od.staff) return;
      if (a.staff && od.staff !== a.staff) return;
      onc++;
      if (!od.done) return;
      total++;
      var s1 = kbHmMin(od.startTime), e1 = kbHmMin(od.endTime), dur = null;
      if (s1 != null && e1 != null) { dur = e1 - s1; if (dur < 0) dur += 1440; ms += dur; mn++; }
      if (by !== 'none') T.add(key(ds, ocKindLabel(ocKind(od)), od.staff), 1, dur);
    });
    o = { what: 'オンコール対応（対応済み）', total: total, oncall_days: onc, days_with_data: onc };
    if (mn) { o.total_min = ms; o.avg_min = Math.round(ms / mn); }
  } else if (a.kind === 'hd') {
    var cat = { '日中透析室': 0, '準夜': 0, 'BW': 0, '病棟': 0, '特殊治療': 0, '緊急': 0 }, sp = kbTally('none'), hdDays = 0;
    if (a.hd_type && !(a.hd_type in cat)) a.hd_type = '';
    days.forEach(function(ds) {
      var pg = Dx.pages[ds], c = pg.hdCount; if (!c) return;
      hdDays++;
      var spList = hdCountSpFilled(pg);
      if (a.staff) {
        spList.forEach(function(x) { if ((x.staff || []).indexOf(a.staff) !== -1) { total++; sp.add(x.n); if (by !== 'none') T.add(key(ds, '特殊治療', a.staff)); } });
        return;
      }
      var v = { '日中透析室': hdCountN(c.day), '準夜': hdCountN(c.night), 'BW': hdCountN(c.bw), '病棟': hdWardN(pg), '特殊治療': spList.length, '緊急': hdEmCount(pg) };
      Object.keys(v).forEach(function(k) {
        if (!v[k] || (a.hd_type && k !== a.hd_type)) return;
        cat[k] += v[k]; total += v[k];
        if (by !== 'none' && by !== 'staff') T.add(key(ds, k, ''), v[k]);
      });
      spList.forEach(function(x) { sp.add(x.n); });
    });
    o = { what: a.staff ? '特殊治療の実施（担当者で絞った）' : '血液浄化の実施件数' + (a.hd_type ? '（' + a.hd_type + '）' : ''), total: total, days_with_data: hdDays };
    if (!a.staff && !a.hd_type) o.by_type = cat;
    var sps = sp.out(20); if (sps.length) o.special_treatments = sps;
  } else if (a.kind === 'mw') {
    days.forEach(function(ds) {
      var pg = Dx.pages[ds];
      if (a.staff || by === 'staff') {
        mwItems(pg).filter(mwItemFilled).forEach(function(b) {
          var st = kbArr(b.staff);
          if (a.staff && st.indexOf(a.staff) === -1) return;
          total++;
          if (by !== 'none') (by === 'staff' ? (st.length ? st : ['（実施者なし）']) : [key(ds, '6MW', '')]).forEach(function(x) { T.add(x); });
        });
        return;
      }
      var n = mwCount(pg); if (!n) return;
      total += n; if (by !== 'none') T.add(key(ds, '6MW', ''), n);
    });
    o = { what: '6分間歩行', total: total };
  } else if (a.kind === 'psg') {
    days.forEach(function(ds) {
      var pg = Dx.pages[ds];
      if (!(pg.ops && String(pg.ops.psg_on || '').trim())) return;
      total++; if (by !== 'none' && by !== 'staff') T.add(key(ds, 'PSG', ''));
    });
    o = { what: 'PSG装着', total: total };
  } else if (a.kind === 'duty') {
    days.forEach(function(ds) {
      var pg = Dx.pages[ds], du = pg.duties || {};
      kbArr(getDutyCfg(pg)).forEach(function(sl) {
        if (!sl || !sl.id || !kbHas(sl.label, a.duty)) return;
        var who = du[sl.id]; if (!who) return;
        if (a.staff && who !== a.staff) return;
        total++; if (ds > kbYmdOf(new Date())) o.upcoming = (o.upcoming || 0) + 1;
        if (by !== 'none') T.add(key(ds, sl.label || '', who));
      });
    });
    o = { what: '担当枠に入った回数' + (a.duty ? '（' + a.duty + '）' : ''), total: total, upcoming: o.upcoming };
  } else return { error: 'kind が分かりません' };
  o.period = r.from + '〜' + r.to;
  o.days_with_records = days.length;
  if (by !== 'none') { o.group_by = by; o.groups = T.out(); }
  return o;
}
/* 1日の連絡表 */
function kbToolGetDay(a, Dx, safe) {
  var ds = kbIsYmd(a.date) ? a.date : '';
  if (!ds) return { error: '日付の形が違います（YYYY-MM-DD）' };
  var pg = Dx.pages && Dx.pages[ds];
  if (!pg) return { date: ds, exists: false, note: 'この日の連絡表はありません' };
  var o = { date: ds + '（' + kbWdOf(ds) + '）', exists: true };
  o.duties = kbArr(getDutyCfg(pg)).filter(function(sl) { return sl && sl.id; }).map(function(sl) { return { slot: sl.label || '', staff: (pg.duties || {})[sl.id] || '' }; });
  o.cases = [];
  [['ope', 'オペ'], ['cath', 'カテ']].forEach(function(k) {
    opsItemsOf(pg, k[0]).forEach(function(it) {
      if (!opsItemFilled(it)) return;
      var c = { kind: k[1], title: opsItemTitle(it, k[0]), time: opsItemTimeLabel(it), staff: opsItemStaff(it) };
      if (it.done) c.done = true; if (it.cancelled) c.cancelled = true; if (it.emergency) c.emergency = true;
      if (opsItemIsRobot(it)) c.robot = true;
      o.cases.push(c);
    });
  });
  var od = pg.ocData;
  if (od && od.staff) o.oncall = { staff: od.staff, done: !!od.done, type: od.done ? ocKindLabel(ocKind(od)) : '', start: od.startTime || '', end: od.endTime || '' };
  var ev = kbArr(pg.events).concat(kbArr(((Dx.evts || {})[ds.slice(0, 7)] || {})[parseInt(ds.slice(8), 10)])).filter(function(x) { return typeof x === 'string' && x; });
  o.events = ev.map(function(x) { return safe(x, 60); }).filter(Boolean);
  if (pg.hdCount) o.blood_purification_total = hdCountTotal(pg);
  var memos = [];
  [['memos', 'CE'], ['hdMemos', 'HD']].forEach(function(th) {
    kbArr(pg[th[0]]).forEach(function(m) { if (m && m.text && memos.length < 10) memos.push({ side: th[1], done: !!m.done, text: safe(m.text, 160) }); });
  });
  o.handover_memos = memos;
  return o;
}
/* 勤務表 */
function kbToolGetShift(a, Dx) {
  var r = kbRange(a), out = [], d = new Date(r.from + 'T00:00:00'), end = r.to, n = 0;
  while (n < 31) {
    var ds = kbYmdOf(d); if (ds > end) break;
    var si = getShiftForDay(ds), row = { date: ds + '（' + kbWdOf(ds) + '）' };
    if (a.staff) {
      var codes = [];
      si.ce.forEach(function(x) { if (x.name === a.staff) codes.push('CE'); });
      si.hd.forEach(function(x) { if (x.name === a.staff) codes.push('HD ' + (x.shift || '')); });
      si.oc.forEach(function(x) { if (x.name === a.staff) codes.push('OC'); });
      si.nd.forEach(function(x) { if (x.name === a.staff) codes.push('宿直'); });
      si.hn.forEach(function(x) { if (x.name === a.staff) codes.push('本院 ' + (x.code || '')); });
      row.work = codes.length ? codes.join('・') : '（勤務表に記載なし・休みなど）';
    } else {
      row.ce = si.ce.map(function(x) { return x.name; });
      row.hd = si.hd.map(function(x) { return { staff: x.name, role: x.shift || '' }; });
      if (si.oc.length) row.oc = si.oc.map(function(x) { return x.name; });
      if (si.nd.length) row.night_duty = si.nd.map(function(x) { return x.name; });
      if (si.hn.length) row.to_main_hospital = si.hn.map(function(x) { return x.name; });
      if (si.help.length) row.help_from_other = si.help.map(function(x) { return x.name; });
    }
    out.push(row); d.setDate(d.getDate() + 1); n++;
  }
  return { period: r.from + '〜' + (out.length ? out[out.length - 1].date.slice(0, 10) : r.to), days: out, note: n >= 31 ? '31日までしか見ません' : undefined };
}
/* 休み：勤務表に載っている人ごとに、勤務の無い日と、連絡表の「休」の印（hdAbsent・dutyAbsent・休み枠）を数える */
/* canReq(氏名)：その人の勤務希望の種類を見てよいか（勤務希望の「見え方」の設定に従う。無ければ見せない） */
function kbToolAbsences(a, Dx, canReq) {
  var r = kbRange(a), people = {}, months = {}, d = new Date(r.from + 'T00:00:00'), n = 0;
  var hol = (typeof jpHolidayName === 'function') ? jpHolidayName : function() { return ''; };
  var rec = function(nm) { return people[nm] || (people[nm] = { staff: nm, off_days: 0, weekday_off: 0, off_dates: [], sudden_off_dates: [] }); };
  while (n < 400) {
    var ds = kbYmdOf(d); if (ds > r.to) break;
    var ym = ds.slice(0, 7), day = parseInt(ds.slice(8), 10), md = (Dx.shift || {})[ym];
    if (md) {
      months[ym] = 1;
      Object.keys(md).forEach(function(nm) {
        var row = md[nm]; if (!row) return;
        var info = row[day];
        if (info && info.help) return;            /* 他部署からのヘルプは数えない */
        if (Object.keys(row).every(function(k) { var x = row[k]; return !x || x.help; })) return;
        if (info && (info.shift || info.hd || info.oc || info.nd || info.hn)) return;   /* 勤務あり（OC・宿直・本院を含む） */
        var p = rec(nm); p.off_days++; p.off_dates.push(ds);
        /* 勤務希望に出していた種類（有休・計画年休・夏休みなど）があれば添える */
        var rq = (canReq && canReq(nm)) ? (((Dx.shiftReq || {})[ym] || {})[nm] || {})[String(day)] : '';
        if (typeof rq === 'string' && rq) { p.requested = p.requested || {}; (typeof srqParts === 'function' ? srqParts(rq) : rq.split('＋')).forEach(function(c) { p.requested[c] = (p.requested[c] || 0) + 1; }); }
        var wd = d.getDay(); if (wd !== 0 && wd !== 6 && !hol(ds)) p.weekday_off++;
      });
    }
    var pg = (Dx.pages || {})[ds];
    if (pg) {
      var marks = {};
      Object.keys(pg.hdAbsent || {}).forEach(function(nm) { if (pg.hdAbsent[nm]) marks[nm] = 1; });
      Object.keys(pg.dutyAbsent || {}).forEach(function(k) { var nm = pg.dutyAbsent[k]; if (typeof nm === 'string' && nm) marks[nm] = 1; });
      var ppl = (pg.placement && pg.placement.people) || {};
      Object.keys(ppl).forEach(function(nm) { if (ppl[nm] && ppl[nm].spot === 'off') marks[nm] = 1; });
      Object.keys(marks).forEach(function(nm) { rec(nm).sudden_off_dates.push(ds); });
    }
    d.setDate(d.getDate() + 1); n++;
  }
  var list = Object.keys(people).map(function(k) { return people[k]; });
  if (a.staff) list = list.filter(function(p) { return p.staff === a.staff; });
  list.sort(function(x, y) { return y.weekday_off - x.weekday_off || y.sudden_off_dates.length - x.sudden_off_dates.length; });
  list.forEach(function(p) { if (p.off_dates.length > 12) { p.off_dates = p.off_dates.slice(0, 12); p.off_dates_more = true; } });
  var o = { period: r.from + '〜' + r.to, people: list.slice(0, 40), months_with_shift: Object.keys(months),
    note: '休み＝勤務表で CE・HD・OC・宿直・本院のどれも入っていない日（土日祝を含む。weekday_off は平日だけ。出張・研修など勤務表に残らない勤務も含まれうる）。requested＝その日に勤務希望で出していた種類。sudden_off_dates＝連絡表で当日に付けた「休」' };
  if (!o.months_with_shift.length) o.note = 'この期間の勤務表が取り込まれていない';
  return o;
}
/* 一覧（マスタ） */
function kbToolGetMaster(a, Dx) {
  var k = a.kind, items = [];
  if (k === 'ope' || k === 'cath') items = eduCatItems(k).map(function(x) { return (x.dept ? x.dept + '｜' : '') + x.label; });
  else if (k === 'duties') items = kbArr(getDutyMaster()).map(function(x) { return x && x.label; });
  else if (k === 'supplies') supMasterOf().forEach(function(g) { kbArr(g.items).forEach(function(it) { items.push((g.kind ? g.kind + '｜' : '') + it.n); }); });
  else if (k === 'hd_treatments') items = kbArr(Dx.hdTreatments).map(function(x) { return typeof x === 'string' ? x : (x && x.n); });
  else if (k === 'devices') items = devMasterOf().map(function(g) { return g.n + '（' + g.items.length + '台）'; });
  else if (k === 'staff') items = kbArr(Dx.stf).filter(function(n) { return typeof n === 'string' && !(Dx.stfHidden && Dx.stfHidden[n]); });
  else return { error: 'kind が分かりません' };
  items = items.filter(Boolean);
  return { kind: k, count: items.length, items: items.slice(0, 200) };
}

/* アプリの使い方（index.html の GD_CARDS・GD_FAQ＝使い方タブの中身）。言葉の重なりで近いものを返す */
function kbToolAppHelp(a, cards, faq) {
  cards = kbArr(cards); faq = kbArr(faq);
  var qw = kbQueryTokens(String(a.query || ''));
  var score = function(txt) { var tk = kbTokens(txt), s = 0; Object.keys(qw).forEach(function(w) { if (tk.indexOf(w) !== -1) s += qw[w]; }); return s; };
  var cs = cards.map(function(c) {
    var steps = kbArr(c.steps).filter(function(x) { return typeof x === 'string'; });
    return { title: c.t, summary: c.s, steps: steps, sc: score(c.t + ' ' + c.s) * 2 + score(steps.join(' ')) };
  });
  var fs = faq.map(function(f) { return { q: f[0], a: f[1], sc: score(f[0]) * 2 + score(f[1]) }; });
  var top = cs.filter(function(c) { return c.sc > 0; }).sort(function(x, y) { return y.sc - x.sc; }).slice(0, 3);
  var topf = fs.filter(function(f) { return f.sc > 0; }).sort(function(x, y) { return y.sc - x.sc; }).slice(0, 3);
  var o = { where: '使い方はトップの「ヘルプ」→「使い方」で見られる' };
  if (!top.length && !topf.length) {
    o.note = 'ぴったりの項目が無いので、使い方の一覧を返す';
    o.sections = cs.map(function(c) { return { title: c.title, summary: c.summary }; });
  } else {
    o.sections = top.map(function(c) { return { title: c.title, summary: c.summary, steps: c.steps }; });
    if (topf.length) o.faq = topf.map(function(f) { return { q: f.q, a: f.a }; });
  }
  return o;
}

/* ---------- 伏せ字（道具の結果用） ---------- */
var KB_AG_NAME_KEYS = { staff: 1, ce: 1, oc: 1, night_duty: 1, to_main_hospital: 1, help_from_other: 1 };
/* 人の名前が入る欄は値そのものを伏せ字に（名簿に無いヘルプの人も漏らさない）。ほかの文字は kbMask を通す */
function kbAgMask(ctx, v, key, staffKind) {
  if (v == null) return v;
  if (Array.isArray(v)) return v.map(function(x) { return kbAgMask(ctx, x, key, staffKind); });
  if (typeof v === 'object') {
    var o = {}, sk = staffKind || (v.group_by === 'staff');
    Object.keys(v).forEach(function(k) {
      if (k === 'groups' && v.group_by === 'staff') o[k] = v[k].map(function(g) { return Object.assign({}, g, { key: kbAgName(ctx, g.key) }); });
      else o[k] = kbAgMask(ctx, v[k], k, sk);
    });
    return o;
  }
  if (typeof v !== 'string') return v;
  if (KB_AG_NAME_KEYS[key]) return kbAgName(ctx, v);
  if (key === 'items' && staffKind === 'staffList') return kbAgName(ctx, v);
  return kbMask(ctx, v);
}
function kbAgName(ctx, v) {
  v = String(v || '').trim();
  if (!v || /^（/.test(v)) return v;
  return kbPh(ctx, v, 'p');
}
function kbAgUnmaskArgs(ctx, a) {
  var o = {};
  Object.keys(a || {}).forEach(function(k) { var v = a[k]; o[k] = typeof v === 'string' ? kbUnmask(ctx, v).trim().slice(0, 200) : v; });
  return o;
}
/* AIの答えを確かめる：本文の番号が渡した根拠の範囲にあるか */
function kbAgCheck(args, n) {
  if (!args || typeof args.text !== 'string' || !args.text.trim()) return null;
  var inText = kbCiteNums(args.text);
  if (inText.some(function(x) { return x < 1 || x > n; })) return null;
  var cites = kbArr(args.cites).map(function(x) { return parseInt(x, 10); }).filter(function(x) { return x >= 1 && x <= n; });
  inText.forEach(function(x) { if (cites.indexOf(x) === -1) cites.push(x); });
  return { answer: args.text.slice(0, 3000), cites: cites, none: !!args.none };
}
/* 本文の根拠の番号（[1] も [1, 4] も [1、4] も） */
var KB_CITE_RE = /\[(\d+(?:\s*[,、，]\s*\d+)*)\]/g;
function kbCiteNums(t) {
  var out = [];
  String(t || '').replace(KB_CITE_RE, function(m, g) { g.split(/[,、，]/).forEach(function(x) { var v = parseInt(x, 10); if (out.indexOf(v) === -1) out.push(v); }); return m; });
  return out;
}
function kbCiteChips(html) {
  return html.replace(KB_CITE_RE, function(m, g) {
    return g.split(/[,、，]/).map(function(x) { var v = parseInt(x, 10); return '<span class="kb-cite" onclick="kbCite(' + v + ')">' + v + '</span>'; }).join('');
  });
}
/* 画面に出す「何をしたか」の一言 */
function kbMd(ds) { if (!kbIsYmd(ds)) return ds || ''; var p = ds.split('-'); return (+p[1]) + '/' + (+p[2]); }
function kbPeriodLabel(a) {
  var r = kbRange(a);
  return r.from === r.to ? kbMd(r.from) : kbMd(r.from) + '〜' + kbMd(r.to) + (r.from.slice(0, 4) !== String(new Date().getFullYear()) ? '（' + r.from.slice(0, 4) + '年）' : '');
}
var KB_GROUP_LABEL = { dept: '科別', procedure: '術式別', staff: '担当者別', month: '月別', weekday: '曜日別', day: '日別', type: '種類別' };
function kbToolLabel(name, a) {
  a = a || {};
  var g = a.group_by && a.group_by !== 'none' ? '・' + (KB_GROUP_LABEL[a.group_by] || a.group_by) : '';
  if (name === 'search_records') return '記録を探す「' + (a.query || '') + '」';
  if (name === 'count_cases') {
    var f = [a.robot && 'ロボット', a.lap && '腹腔鏡', a.emergency && '急患', a.scope && 'スコープ依頼', a.dept, a.procedure, a.staff].filter(Boolean);
    return '数える：' + (a.kind === 'ope' ? 'オペ' : a.kind === 'cath' ? 'カテ' : 'オペ・カテ') + (f.length ? '（' + f.join('・') + '）' : '') + ' ' + kbPeriodLabel(a) + g;
  }
  if (name === 'count_work') {
    var w = { oc: 'オンコール', hd: '血液浄化' + (a.hd_type ? '（' + a.hd_type + '）' : ''), mw: '6MW', psg: 'PSG', duty: '担当' + (a.duty ? '「' + a.duty + '」' : '') }[a.kind] || a.kind;
    return '数える：' + w + (a.staff ? '（' + a.staff + '）' : '') + ' ' + kbPeriodLabel(a) + g;
  }
  if (name === 'get_day') return '連絡表を見る：' + kbMd(a.date);
  if (name === 'get_absences') return '休みを数える：' + kbPeriodLabel(a) + (a.staff ? '（' + a.staff + '）' : '');
  if (name === 'get_shift') return '勤務表を見る：' + kbPeriodLabel(a) + (a.staff ? '（' + a.staff + '）' : '');
  if (name === 'app_help') return 'アプリの使い方を調べる' + (a.query ? '「' + a.query + '」' : '');
  if (name === 'get_master') return '一覧を見る：' + ({ ope: 'オペの術式', cath: 'カテの種別', duties: '担当枠', supplies: '使用物品', hd_treatments: 'HD特殊治療', devices: '機器', staff: '職員' }[a.kind] || a.kind);
  return name;
}
/* 道具を動かす。ag = {ctx, ev:[null, …]}。根拠を ev に足し、AIへ返す（伏せ字済みの）結果を返す */
var KB_TOOLS = {
  count_cases: function(a) { return kbToolCountCases(a, D); },
  count_work: function(a) { return kbToolCountWork(a, D); },
  get_day: function(a, ag) { return kbToolGetDay(a, D, function(t, max) { var m = kbMask(ag.ctx, t); return kbPhiBad(m) ? '（患者情報の疑いがあるため省略）' : t.slice(0, max); }); },
  get_shift: function(a) { return kbToolGetShift(a, D); },
  get_absences: function(a) {
    /* 勤務希望は画面と同じ範囲だけ：管理者・デベロッパ、見え方が「全員の種類」、または本人の分 */
    var me = (typeof taskSelfName === 'function') ? taskSelfName() : '';
    var all = (typeof adminLike === 'function' && adminLike()) || (typeof shiftReqVisibility === 'function' && shiftReqVisibility() === 'all');
    return kbToolAbsences(a, D, function(nm) { return all || (!!me && nm === me); });
  },
  get_master: function(a) { return kbToolGetMaster(a, D); },
  app_help: function(a) { return kbToolAppHelp(a, typeof GD_CARDS === 'undefined' ? [] : typeof gdSteps !== 'function' ? GD_CARDS : GD_CARDS.map(function(c) { return { t: c.t, s: c.s, steps: gdSteps(c).map(function(x) { return x.t; }) }; }), typeof GD_FAQ !== 'undefined' ? GD_FAQ : []); },
  search_records: null   /* 画面側（kbAgSearch）。意味の検索が非同期のため */
};
function kbRunTool(ag, name, a) {
  var label = kbToolLabel(name, a);
  if (name === 'search_records') return kbAgSearch(ag, a, label);
  var fn = KB_TOOLS[name];
  var raw;
  try { raw = fn ? fn(a, ag) : { error: '使えない道具です' }; } catch (e) { raw = { error: '調べられませんでした（' + (e && e.message || e) + '）' }; }
  var n = ag.ev.length;
  ag.ev.push({ n: n, tool: name, label: label, args: a, raw: raw });
  var masked = kbAgMask(ag.ctx, raw, '', name === 'get_master' && a.kind === 'staff' ? 'staffList' : '');
  masked.n = n;
  return Promise.resolve({ label: label, masked: masked, ns: [n] });
}
function kbAgSearch(ag, a, label) {
  var q = String(a.query || '').slice(0, 200);
  var run = function(qv) {
    var r = kbRank(KB.ix, q, qv, KB.vecs), hits = r.hits.slice(0, KB_AGENT_DOCS), ns = [];
    var results = hits.map(function(h) {
      var d = h.doc, n = ag.ev.length, body = (d.title ? '見出し：' + d.title + '\n' : '') + d.text + (d.img ? '\n［写真の文字］' + d.img : '');
      var text = kbMask(ag.ctx, body).slice(0, 1200);
      if (kbPhiBad(text)) text = '（患者情報の疑いがあるため、この記録の本文は送っていません）';
      ag.ev.push({ n: n, tool: 'search_records', label: label, args: a, doc: d });
      ns.push(n);
      return { n: n, date: d.ds || '', kind: (KB_KIND[d.kind] || {}).n || '', category: d.cat || '', text: text };
    });
    return { label: label, masked: { query: kbMask(ag.ctx, q), results: results, note: results.length ? undefined : '見つかりませんでした' }, ns: ns };
  };
  kbEnsureIndex();
  if (KB.sem === 'ready') return kbEmbed(['検索クエリ: ' + q]).then(function(v) { return run(v[0]); }, function() { return run(null); });
  return Promise.resolve(run(null));
}

/* =====================================================================
   ここから下は画面（ブラウザでだけ動く）
   ===================================================================== */
var KB = {
  docs: null, ix: null, dirty: true, vecs: {}, imgs: {}, imgsLoaded: false,
  sem: 'off', semDone: 0, semTotal: 0, semErr: '', remoteOk: null,
  q: '', res: null, ai: null, aiBusy: false, worker: null, wq: {}, wid: 0, ctx: null, syncTimer: null
};
/* ネットにつながっていない・災害モードのときは Firebase を待たない（once() は回線が戻るまで返らないため） */
function kbNetDown() { return (typeof _offlineMode !== 'undefined' && _offlineMode) || (typeof navigator !== 'undefined' && navigator.onLine === false); }
function kbTimeout(p, ms, val) { return Promise.race([p, new Promise(function(res) { setTimeout(function() { res(val); }, ms); })]); }
function kbIsLocal() { return (typeof roboIsLocal === 'function') ? roboIsLocal() : true; }
function kbAiUrl() {
  /* 試し用の上書き（端末ごと）。ログインの証明を送る先になるので、自分たちの中継役（index.html の WORKER_OWN_RE）だけ・管理者とデベロッパだけ受け付ける。ログアウトで消える */
  try {
    var o = localStorage.getItem('ce2_kb_ai_url');
    if (o && WORKER_OWN_RE.test(o) && (kbIsLocal() || (typeof adminLike === 'function' && adminLike()))) return o.replace(/\/+$/, '');
  } catch (e) {}
  return KB_AI_URL;
}
function kbAiAvail() { return !(typeof _offlineMode !== 'undefined' && _offlineMode) && (kbIsLocal() || !!kbAiUrl()); }

/* --- ログアウトしたら（index.html から）：前の人の検索結果・AIの答え・名簿を残さない --- */
function kbReset() {
  KB.q = ''; KB.res = null; KB.ai = null; KB.rec = null; KB.ctx = null; KB.ag = null;
  KB.imgs = {}; KB.imgsLoaded = false; KB.dirty = true; KB.docs = null; KB.ix = null;
  var root = document.getElementById('kb-root');
  if (root) { root._built = false; root.innerHTML = ''; }
  kbModalClose();
}
/* --- データが届いたら（index.html のリスナーから） --- */
function kbOnData() {
  KB.dirty = true;
  KB.ctx = null;   /* 職員・メーカーの名前が増えたら伏せ字の名簿も作り直す（次に送るときに作る） */
  if (KB.sem === 'ready' || KB.sem === 'building') {
    clearTimeout(KB.syncTimer);
    KB.syncTimer = setTimeout(function() { kbEnsureIndex(); kbFillVecs(); }, 5000);
  }
}
function kbEnsureIndex() {
  if (!KB.dirty && KB.ix) return;
  KB.docs = kbCollect(D, (typeof _boardData !== 'undefined') ? _boardData : {}, KB.imgs);
  KB.ix = kbIndex(KB.docs);
  KB.dirty = false;
}

/* --- 写真の書き起こしを読む（/kb/img、プレビューは端末内） --- */
function kbLoadImgs() {
  if (KB.imgsLoaded) return Promise.resolve();
  if (kbIsLocal()) {
    try { KB.imgs = JSON.parse(localStorage.getItem('ce2_kbimg_pv') || '{}') || {}; } catch (e) { KB.imgs = {}; }
    KB.imgsLoaded = true; KB.dirty = true; return Promise.resolve();
  }
  if (kbNetDown() || !fbDB) return Promise.resolve();   /* 読めないときは写真の文字なしで探す（次の検索でまた試す） */
  return kbTimeout(fbDB.ref('/kb/img').once('value').then(function(s) { return { v: s.val() || {} }; }, function() { return { v: {} }; }), 4000, null)
    .then(function(r) { if (!r) return; KB.imgs = r.v; KB.imgsLoaded = true; KB.dirty = true; });
}

/* --- 端末に置く数値（IndexedDB cenote-kb） --- */
function kbIdb() {
  if (KB._idb) return KB._idb;
  /* 端末の保存場所が使えない（プライベートブラウズなど）・返事が無いときは、保存せずに進める */
  KB._idb = kbTimeout(new Promise(function(res) {
    try {
      var r = indexedDB.open('cenote-kb', 1);
      r.onupgradeneeded = function() { r.result.createObjectStore('vec'); };
      r.onsuccess = function() { res(r.result); };
      r.onerror = function() { res(null); };
      r.onblocked = function() { res(null); };
    } catch (e) { res(null); }
  }), 3000, null);
  return KB._idb;
}
function kbIdbAll() {
  return kbIdb().then(function(db) {
    if (!db) return {};
    return new Promise(function(res) {
      var out = {}, tx, st, rq;
      try { tx = db.transaction('vec', 'readonly'); st = tx.objectStore('vec'); rq = st.openCursor(); } catch (e) { res(out); return; }
      rq.onsuccess = function() { var c = rq.result; if (c) { out[c.key] = c.value; c.continue(); } else res(out); };
      rq.onerror = function() { res(out); };
    });
  });
}
function kbIdbPut(obj) {
  return kbIdb().then(function(db) {
    if (!db) return;
    return new Promise(function(res) {
      var tx, st;
      try { tx = db.transaction('vec', 'readwrite'); st = tx.objectStore('vec'); Object.keys(obj).forEach(function(k) { st.put(obj[k], k); }); } catch (e) { res(); return; }
      tx.oncomplete = res; tx.onerror = res;
    });
  });
}

/* --- 意味検索の部品（Web Worker の中でモデルを動かす。画面を止めないため） --- */
function kbWorkerSrc() {
  return "import { pipeline, env } from '" + KB_TF_URL + "';\n" +
    "let ex = null;\n" +
    "self.onmessage = async (e) => { const m = e.data;\n" +
    "  try {\n" +
    /* 置き場所を「別のサーバー」として自分の models/ に向ける。localModelPath に http の住所を入れると、
       ブラウザ版はファイルの有無を確かめずに「無い」とみなし、トークナイザーが読めない（Node版では起きない） */
    "    if (m.type === 'init') { env.allowLocalModels = false; env.allowRemoteModels = true; env.remoteHost = m.base; env.remotePathTemplate = '{model}/';\n" +
    "      ex = await pipeline('feature-extraction', m.model, { dtype: 'q8' }); self.postMessage({ type: 'ready' }); }\n" +
    "    else if (m.type === 'embed') { const out = await ex(m.texts, { pooling: 'mean', normalize: true });\n" +
    "      const data = out.data; self.postMessage({ type: 'vecs', id: m.id, dim: out.dims[out.dims.length - 1], data: data }, [data.buffer]); }\n" +
    "  } catch (err) { self.postMessage({ type: 'err', id: m.id, msg: String(err && err.message || err) }); }\n" +
    "};\n";
}
function kbSemInit() {
  if (KB.worker) return KB.workerReady;
  KB.workerReady = new Promise(function(res, rej) {
    var w;
    try {
      var url = URL.createObjectURL(new Blob([kbWorkerSrc()], { type: 'text/javascript' }));
      w = new Worker(url, { type: 'module' });
    } catch (e) { rej(e); return; }
    KB.worker = w;
    var t = setTimeout(function() { rej(new Error('モデルの読み込みが時間切れになりました')); }, 120000);
    w.onmessage = function(e) {
      var m = e.data;
      if (m.type === 'ready') { clearTimeout(t); res(); return; }
      var cb = KB.wq[m.id]; if (!cb) { if (m.type === 'err') { clearTimeout(t); rej(new Error(m.msg)); } return; }
      delete KB.wq[m.id];
      if (m.type === 'err') cb.rej(new Error(m.msg));
      else {
        var out = [], dim = m.dim, arr = new Float32Array(m.data);
        for (var i = 0; i < arr.length / dim; i++) out.push(arr.subarray(i * dim, (i + 1) * dim));
        cb.res(out);
      }
    };
    w.onerror = function(e) { clearTimeout(t); rej(new Error(e.message || '部品を読み込めませんでした')); };
    var base = new URL('models/', location.href).href;
    w.postMessage({ type: 'init', base: base, model: KB_MODEL });
  });
  return KB.workerReady;
}
function kbEmbed(texts) {
  return kbSemInit().then(function() {
    return new Promise(function(res, rej) {
      var id = ++KB.wid; KB.wq[id] = { res: res, rej: rej };
      KB.worker.postMessage({ type: 'embed', id: id, texts: texts });
    });
  });
}

/* --- 数値をそろえる：端末 → サーバーの差分 → 足りない分を計算して両方へ --- */
function kbSemStart() {
  if (KB.sem !== 'off' && KB.sem !== 'error') return;
  KB.sem = 'loading'; kbRenderStatus();
  kbIdbAll().then(function(all) {
    var since = (all.__since && all.__since.ts) || 0;
    Object.keys(all).forEach(function(k) { if (k !== '__since') KB.vecs[k] = { h: all[k].h, f: kbDequant(all[k]) }; });
    if (kbIsLocal() || !fbDB) return;
    if (kbNetDown()) { KB.remoteOk = false; return; }
    return kbTimeout(fbDB.ref('/kb/vec').orderByChild('ts').startAt(since + 1).once('value'), 15000, null).then(function(s) {
      if (!s) { KB.remoteOk = false; return; }   /* 時間切れ：手元の数値だけで進め、この画面ではサーバーに書かない */
      var v = s.val() || {}, put = {}, mx = since;
      Object.keys(v).forEach(function(k) {
        var o = v[k]; if (!o || !o.v) return;
        KB.vecs[k] = { h: o.h, f: kbDequant(o) }; put[k] = { h: o.h, s: o.s, v: o.v };
        if (o.ts > mx) mx = o.ts;
      });
      put.__since = { ts: mx };
      KB.remoteOk = true;
      return kbIdbPut(put);
    }).catch(function() { KB.remoteOk = false; });
  }).then(function() {
    return kbSemInit();
  }).then(function() {
    kbEnsureIndex();
    return kbFillVecs();
  }).catch(function(e) {
    KB.sem = 'error'; KB.semErr = (e && e.message) || String(e);
    kbRenderStatus();
  });
}
function kbFillVecs() {
  if (KB.filling) return KB.filling;
  var need = KB.docs.filter(function(d) { var v = KB.vecs[d.key]; return !v || v.h !== d._h; });
  KB.semTotal = need.length; KB.semDone = 0;
  if (!need.length) { KB.sem = 'ready'; kbRenderStatus(); return Promise.resolve(); }
  KB.sem = 'building'; kbRenderStatus();
  var B = 8, i = 0, pending = {};
  function flushRemote(force) {
    var keys = Object.keys(pending);
    if (!keys.length || (!force && keys.length < 40)) return Promise.resolve();
    var upd = pending; pending = {};
    if (kbIsLocal() || KB.remoteOk === false || !fbDB || kbNetDown()) return Promise.resolve();
    var ts = firebase.database.ServerValue.TIMESTAMP;
    Object.keys(upd).forEach(function(k) { upd[k].ts = ts; });
    return fbDB.ref('/kb/vec').update(upd).catch(function() { KB.remoteOk = false; });
  }
  function step() {
    if (i >= need.length) return flushRemote(true);
    var batch = need.slice(i, i + B); i += B;
    return kbEmbed(batch.map(function(d) { return '検索文書: ' + d._emb; })).then(function(vs) {
      var put = {};
      batch.forEach(function(d, j) {
        var qz = kbQuant(vs[j]);
        KB.vecs[d.key] = { h: d._h, f: kbDequant(qz) };
        put[d.key] = { h: d._h, s: qz.s, v: qz.v };
        pending[d.key] = { h: d._h, s: qz.s, v: qz.v };
      });
      KB.semDone += batch.length; kbRenderStatus();
      return kbIdbPut(put).then(function() { return flushRemote(false); }).then(step);
    });
  }
  KB.filling = step().then(function() { KB.sem = 'ready'; KB.filling = null; kbRenderStatus(); },
    function(e) { KB.filling = null; KB.sem = 'error'; KB.semErr = (e && e.message) || String(e); kbRenderStatus(); });
  return KB.filling;
}

/* --- 画面 --- */
function kbCss() {
  if (document.getElementById('kb-css')) return;
  var st = document.createElement('style'); st.id = 'kb-css';
  st.textContent = [
    '#kb-root{max-width:860px}',
    '.kb-sec{font-size:12px;font-weight:700;color:var(--txt2);margin:14px 0 6px;padding-bottom:4px;border-bottom:1px solid var(--bdr)}',
    '.kb-rec{display:flex;flex-direction:column;gap:2px;width:100%;text-align:left;background:var(--sur);border:1px solid var(--bdr);border-radius:8px;padding:8px 10px;margin-bottom:6px;cursor:pointer;font:inherit;color:var(--txt)}',
    '.kb-rec:hover{background:var(--ac-bg)}',
    '.kb-rec-d{font-size:12px;font-weight:700;color:var(--ac)}',
    '.kb-rec-s{font-size:12px;color:var(--txt2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.kb-qrow{display:flex;gap:8px}',
    '.kb-qrow input{flex:1;min-width:0;font-size:15px;padding:10px 12px;border:1px solid var(--bdr);border-radius:10px}',
    '.kb-opt{display:flex;flex-wrap:wrap;align-items:center;gap:6px 14px;margin:8px 2px 12px;font-size:12px;color:var(--txt2)}',
    '.kb-opt label{display:inline-flex;align-items:center;gap:5px;cursor:pointer}',
    '.kb-st{font-size:11px;color:var(--txt3)}',
    '.kb-ex{display:flex;flex-wrap:wrap;gap:6px;margin-top:4px}',
    '.kb-ex button{font-size:12px;padding:5px 10px;border-radius:16px;border:1px solid var(--bdr);background:var(--sur2);color:var(--txt1);cursor:pointer}',
    '.kb-ai{border:1px solid color-mix(in srgb,var(--pu) 40%,var(--bdr));background:color-mix(in srgb,var(--pu) 6%,var(--sur));border-radius:12px;padding:12px 14px;margin-bottom:12px}',
    '.kb-ai-h{display:flex;align-items:center;gap:6px;font-weight:700;font-size:13px;color:var(--pu);margin-bottom:6px}',
    '.kb-ai-h small{font-weight:400;color:var(--txt3);font-size:11px}',
    '.kb-ai-b{font-size:14px;line-height:1.7;color:var(--txt1);white-space:normal}',
    '.kb-ai-f{font-size:10.5px;color:var(--txt3);margin-top:8px}',
    '.kb-cite{display:inline-block;min-width:18px;padding:0 4px;margin:0 1px;border-radius:6px;background:var(--pu);color:var(--on-ac);font-size:11px;font-weight:700;text-align:center;cursor:pointer;vertical-align:1px}',
    '.kb-note{font-size:12px;color:var(--txt2);background:var(--sur2);border-radius:8px;padding:8px 10px;margin-bottom:10px}',
    '.kb-card{border:1px solid var(--bdr);border-radius:11px;padding:10px 12px;margin-bottom:8px;background:var(--sur)}',
    '.kb-card.flash{box-shadow:0 0 0 3px color-mix(in srgb,var(--pu) 45%,transparent)}',
    '.kb-cm{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;font-size:11px;color:var(--txt3);margin-bottom:4px}',
    '.kb-no{display:inline-block;min-width:18px;text-align:center;border-radius:6px;background:var(--sur3,var(--sur2));color:var(--txt1);font-weight:700}',
    '.kb-kind{font-weight:700;color:var(--txt2)}',
    '.kb-old{color:var(--or);font-weight:700}',
    '.kb-tt{font-weight:700;font-size:14px;color:var(--txt1);margin-bottom:2px}',
    '.kb-sn{font-size:13px;line-height:1.6;color:var(--txt1)}',
    '.kb-sn mark,.kb-rec mark{background:color-mix(in srgb,var(--gd) 35%,transparent);color:inherit;border-radius:3px;padding:0 1px}',
    '.kb-cf{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:6px;font-size:11px;color:var(--txt3)}',
    '.kb-more{font-size:12px;color:var(--ac);cursor:pointer;background:none;border:none;padding:4px 0}',
    '.kb-bar{height:4px;border-radius:3px;background:var(--sur2);overflow:hidden;margin-top:4px;max-width:220px}',
    '.kb-bar i{display:block;height:100%;background:var(--pu)}',
    '.kb-ocr textarea{width:100%;min-height:180px;font-size:13px;line-height:1.6;padding:8px;border:1px solid var(--bdr);border-radius:8px;box-sizing:border-box}',
    '.kb-ocr .kb-ok{display:flex;align-items:flex-start;gap:6px;font-size:12.5px;margin:10px 0}',
    '.kb-steps{list-style:none;margin:4px 0 0;padding:0;font-size:12px;color:var(--txt2)}',
    '.kb-steps li{display:flex;gap:6px;align-items:baseline;padding:2px 0}',
    '.kb-steps li b{color:var(--pu);font-weight:700;min-width:16px}',
    '.kb-steps li.run{color:var(--txt3)}',
    '.kb-how{margin-top:10px;border-top:1px dashed var(--bdr);padding-top:8px}',
    '.kb-how>summary{cursor:pointer;font-size:12px;font-weight:700;color:var(--txt2)}',
    '.kb-ev{border:1px solid var(--bdr);border-radius:9px;padding:8px 10px;margin:6px 0;background:var(--sur);font-size:12px}',
    '.kb-ev.flash{box-shadow:0 0 0 3px color-mix(in srgb,var(--pu) 45%,transparent)}',
    '.kb-ev-h{display:flex;flex-wrap:wrap;gap:4px 8px;align-items:center;color:var(--txt3);font-size:11px;margin-bottom:4px}',
    '.kb-ev table{border-collapse:collapse;width:100%;max-width:420px}',
    '.kb-ev td{padding:2px 6px;border-bottom:1px solid var(--bdr)}',
    '.kb-ev td.n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}',
    '.kb-ev .tot{font-weight:700;font-size:13px;color:var(--txt1)}',
    '.kb-ev ul{margin:2px 0 0;padding-left:18px}'
  ].join('\n');
  document.head.appendChild(st);
}
var KB_EXAMPLES = ['HUGOのドレープ掛け', 'BI判定ができなかったとき', '今月のロボット手術は何件？', '先月のOCは誰が多かった？'];
function kbRender() {
  var root = document.getElementById('kb-root'); if (!root) return;
  kbCss();
  if (!root._built) {
    root._built = true;
    var aiOn = kbAiOn();
    root.innerHTML =
      '<form class="kb-qrow" onsubmit="kbSearch();return false"><input id="kb-q" type="search" maxlength="200" enterkeyhint="search" autocomplete="off" placeholder="例：VA回診のルールは？">' +
      '<button class="btn btn-p" type="submit">' + (typeof ico === 'function' ? ico('search', 14) : '') + ' 探す</button></form>' +
      '<div class="kb-opt">' + (kbAiAvail()
        ? '<label><input type="checkbox" id="kb-ai-on"' + (aiOn ? ' checked' : '') + ' onchange="kbSetAiOn(this.checked)"> AIが調べて答える</label>'
        : '<span>AIのまとめは準備中です（探すことはできます）</span>') +
      '<span class="kb-st" id="kb-st"></span></div>' +
      '<div id="kb-ai"></div><div id="kb-res"></div>';
    kbRenderEmpty();
  }
  kbRenderStatus();
  kbLoadImgs().then(function() { kbEnsureIndex(); kbSemStart(); });
}
function kbAiOn() { try { return localStorage.getItem('ce2_kb_ai') !== '0'; } catch (e) { return true; } }
function kbSetAiOn(v) { try { localStorage.setItem('ce2_kb_ai', v ? '1' : '0'); } catch (e) {} }
function kbRenderEmpty() {
  var el = document.getElementById('kb-res'); if (!el || KB.res) return;
  el.innerHTML = '<div class="kb-note">掲示板・申し送り・業務マニュアル・OCフローから探します。言い回しが違っても近い記録を出します。名前や術式を入れると、連絡表の記録（担当・術式・OC）も出します。<br>AIを使うと、件数や担当の回数を数えたり、勤務表・連絡表を見比べたりして、筋道を立てて答えます（数字は端末が数えます）。' +
    '<div class="kb-ex">' + KB_EXAMPLES.map(function(x, i) { return '<button type="button" onclick="kbExample(' + i + ')">' + kbEsc(x) + '</button>'; }).join('') + '</div></div>';
}
function kbExample(i) { var q = document.getElementById('kb-q'); if (q) { q.value = KB_EXAMPLES[i]; kbSearch(); } }
function kbRenderStatus() {
  var el = document.getElementById('kb-st'); if (!el) return;
  var h = '';
  if (KB.sem === 'loading') h = '意味検索を準備しています…（初回だけ約40MBを読み込みます）';
  else if (KB.sem === 'building') {
    var p = KB.semTotal ? Math.round(KB.semDone / KB.semTotal * 100) : 0;
    h = '記録を読み込んでいます ' + KB.semDone + '/' + KB.semTotal + '（その間は文字の一致で探します）<div class="kb-bar"><i style="width:' + p + '%"></i></div>';
  }
  else if (KB.sem === 'ready') h = '';
  else if (KB.sem === 'error') h = '意味検索が使えません（文字の一致で探します）';
  el.innerHTML = h;
}

function kbSearch() {
  var inp = document.getElementById('kb-q'); if (!inp) return;
  var q = inp.value.trim(); if (!q) return;
  if (document.activeElement === inp && window.innerWidth <= 768) inp.blur();
  KB.q = q; KB.ai = null; KB.ag = null;
  if (typeof usageHit === 'function') usageHit('kb_q');
  var resEl = document.getElementById('kb-res'), aiEl = document.getElementById('kb-ai');
  if (aiEl) aiEl.innerHTML = '';
  if (resEl) resEl.innerHTML = '<div class="kb-note">探しています…</div>';
  kbLoadImgs().then(function() {
    kbEnsureIndex();
    if (KB.sem === 'ready' || KB.sem === 'building') {
      return kbEmbed(['検索クエリ: ' + q]).then(function(v) { return v[0]; }, function() { return null; });
    }
    return null;
  }).then(function(qv) {
    if (KB.q !== q) return;
    KB.res = kbRank(KB.ix, q, qv, KB.vecs);
    /* 連絡表の記録（担当・術式・OC など。index.html の _doSearch＝以前の横断検索） */
    KB.rec = typeof _doSearch === 'function' ? _doSearch(q) : [];
    KB.recN = KB_REC_SHOW;
    KB.res.weak = kbWeak(KB.res);
    KB.res.q = q;
    kbRenderResults();
    if (kbAiAvail() && kbAiOn()) kbAgent(q);
  });
}
/* AIに質問を検索語へ言い換えてもらい、元の質問と合わせて探し直す（「お腹をふくらませる」→ 気腹 など）。
   先に元の質問の結果を出しておき、言い換えが届いたら差し替える。失敗しても元の結果のまま答えをまとめる */
function kbExpand(q) {
  if (!KB.ctx) KB.ctx = kbMaskCtx(kbNamesFrom(D));
  if (kbPhiQ(q)) { if (KB.res.hits.length) kbAsk(q); return; }   /* kbAsk も同じ判定で送らない */
  var st = document.getElementById('kb-ai');
  if (st) st.innerHTML = '<div class="kb-note">AIが言い換えて探し直しています…</div>';
  var p = kbIsLocal() ? Promise.resolve({ terms: [] }) : kbPost('/expand', { q: kbMask(KB.ctx, q).slice(0, 300) });
  var timeout = new Promise(function(res) { setTimeout(function() { res(null); }, 8000); });
  Promise.race([p, timeout]).then(function(j) {
    if (KB.q !== q) return null;
    var terms = kbExpandTerms(j);
    if (!terms.length) return null;
    var q2 = q + ' ' + terms.join(' ');
    var emb = (KB.sem === 'ready') ? kbEmbed(['検索クエリ: ' + q2]).then(function(v) { return v[0]; }, function() { return null; }) : Promise.resolve(null);
    return emb.then(function(qv2) {
      if (KB.q !== q) return null;
      var r2 = kbRank(KB.ix, q2, qv2, KB.vecs);
      r2.missing = KB.res.missing;      /* 「含む記録はありません」は元の質問の言葉で判断する */
      r2.weak = kbWeak(r2); r2.q = q; r2.terms = terms; r2.hq = q2;
      KB.res = r2;
      kbRenderResults();
      return true;
    });
  }, function() { return null; }).then(function() {
    if (KB.q !== q) return;
    if (st && /言い換えて/.test(st.textContent)) st.innerHTML = '';
    if (KB.res.hits.length) kbAsk(q);
  });
}
/* 言い換えの語を確かめる：文字だけ・30字まで・伏せ字を含まない・8語まで */
function kbExpandTerms(j) {
  return kbArr(j && j.terms).filter(function(t) { return typeof t === 'string'; })
    .map(function(t) { return t.trim().slice(0, 30); })
    .filter(function(t) { return t && t.indexOf('［') === -1; }).slice(0, 8);
}
function kbRenderResults() {
  var el = document.getElementById('kb-res'); if (!el) return;
  var r = KB.res, h = '', rec = KB.rec || [];
  /* 決まり・知識の記録が弱く、連絡表の記録が見つかったとき（「○○ カテ」のような問い）は、連絡表の記録を先に出す */
  var recFirst = rec.length && (!r.hits.length || r.weak);
  if (recFirst) h += kbRecHTML();
  else if (rec.length) h += '<div class="kb-note"><a href="#" onclick="kbRecJump();return false">連絡表の記録も ' + (rec.length >= 100 ? '100日以上' : rec.length + '日') + ' 見つかりました ↓</a></div>';
  if (r.missing.length && !recFirst) {
    h += '<div class="kb-note">「' + r.missing.map(kbEsc).join('」「') + '」を含む記録はありません。' + (r.hits.length ? '近い記録を出しています。' : '') + '</div>';
  }
  if (!r.hits.length) {
    if (!rec.length) h += '<div class="kb-note">見つかりませんでした。言葉を変えて探してみてください。</div>';
    el.innerHTML = h; return;
  }
  if (r.terms && r.terms.length) h += '<div class="kb-note">AIの言い換え「' + r.terms.map(kbEsc).join('・') + '」も合わせて探しました。</div>';
  if (recFirst) h += '<div class="kb-sec">決まり・知識の記録（掲示板・申し送り・マニュアル）</div>';
  else if (r.weak && !r.missing.length) h += '<div class="kb-note">ぴったりの記録は見つかりませんでした。近いものを出しています。</div>';
  var n = (KB.ai && !KB.ai.none) ? Math.max(KB_SHOW, Math.max.apply(null, KB.ai.cites)) : KB_SHOW;
  r.hits.slice(0, Math.min(n, KB_AI_N)).forEach(function(hit, i) { h += kbCardHTML(hit, i); });
  if (rec.length && !recFirst) h += kbRecHTML();
  el.innerHTML = h;
}
/* 連絡表の記録（以前の横断検索の結果）。日付ごとに当たった行を3つまで。押すとその日の連絡表を開く */
function kbRecHTML() {
  var rec = KB.rec || [], n = KB.recN || KB_REC_SHOW;
  var h = '<div class="kb-sec" id="kb-rec">連絡表の記録（担当・術式・申し送り・OC）' + (rec.length >= 100 ? '　新しい100日' : '　' + rec.length + '日') + '</div>';
  rec.slice(0, n).forEach(function(x) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(x.ds)) return; /* 日付の形以外は出さない（属性に入れるため） */
    h += '<button type="button" class="kb-rec" data-ds="' + x.ds + '" onclick="kbOpenDay(this.dataset.ds)"><span class="kb-rec-d">' + kbEsc(x.ds.replace(/-/g, '/')) + '</span>' +
      x.snippets.slice(0, 3).map(function(t) { return '<span class="kb-rec-s">' + kbMark(t, KB.q) + '</span>'; }).join('') +
      (x.snippets.length > 3 ? '<span class="kb-rec-s" style="color:var(--txt3)">ほか' + (x.snippets.length - 3) + '件</span>' : '') + '</button>';
  });
  if (rec.length > n) h += '<button type="button" class="btn btn-g btn-sm" style="margin-top:6px" onclick="KB.recN+=' + KB_REC_SHOW + ';kbRenderResults()">さらに表示（残り' + (rec.length - n) + '日）</button>';
  h += '<div class="kb-note" style="margin-top:6px">名前と業務は空白で区切ると、両方が出てくる日だけに絞れます（例：○○ カテ）。</div>';
  return h;
}
function kbRecJump() { var e = document.getElementById('kb-rec'); if (e) e.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
function kbOpenDay(ds) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(ds)) || !D.pages[ds]) { toast('この日の連絡表は削除されたようです', 'warn'); return; }
  swTab('cal'); openPage(ds);
}
function kbCardHTML(hit, i) {
  var d = hit.doc, k = KB_KIND[d.kind] || {}, now = Date.now();
  var old = d.ts && (now - d.ts) / 864e5 > KB_STALE_DAYS;
  var h = '<div class="kb-card" id="kb-c-' + (i + 1) + '"><div class="kb-cm"><span class="kb-no">' + (i + 1) + '</span>' +
    '<span class="kb-kind">' + kbEsc(k.n || '') + '</span>' + (d.cat ? '<span>' + kbEsc(d.cat) + '</span>' : '') +
    (d.ds ? '<span>' + kbEsc(d.ds.replace(/-/g, '/')) + '</span>' : '') +
    (old ? '<span class="kb-old">⚠ 1年以上前</span>' : '') +
    (d.nimg ? '<span>📷 写真' + d.nimg + (d.img ? '（文字あり）' : '') + '</span>' : '') +
    (d.done ? '<span>済</span>' : '') + '</div>';
  if (d.title) h += '<div class="kb-tt">' + kbEsc(d.title) + '</div>';
  h += '<div class="kb-sn">' + kbSnippet(d, (KB.res && KB.res.hq) || KB.q) + '</div>';
  h += '<div class="kb-cf"><span>' + (hit.dups && hit.dups.length ? '同じ内容の記録がほかに' + hit.dups.length + '件' : '') + '</span>' +
    '<button class="btn btn-g btn-sm" type="button" onclick="kbOpen(' + i + ')">開く</button></div></div>';
  return h;
}
function kbOpen(i) {
  var hit = KB.res && KB.res.hits[i]; if (!hit) return;
  var d = hit.doc;
  if (d.kind === 'board') return kbJumpBoard(d.id);
  if (d.kind === 'memo' || d.kind === 'hdmemo') return kbJumpMemo(d);
  if (d.kind === 'manual') { if (typeof openSP === 'function') openSP(d.task); return; }
  if (d.kind === 'ocflow') { if (typeof openOcFlowModal === 'function') openOcFlowModal(); }
}
function kbJumpBoard(id) {
  if (!_boardData[id]) { toast('この投稿は削除されたようです', 'warn'); return; }
  openBoardPanel();
  if (typeof _boardShowN !== 'undefined') { _boardShowN = 100000; renderBoard(); }
  setTimeout(function() {
    var el = document.getElementById('bpost-' + id);
    if (!el) { toast('投稿を表示できませんでした', 'warn'); return; }
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.style.transition = 'box-shadow .3s'; el.style.boxShadow = '0 0 0 3px var(--gd)';
    setTimeout(function() { el.style.boxShadow = ''; }, 2200);
  }, 120);
}
function kbJumpMemo(d) {
  var want = d.thread === 'hdMemos' ? 'hd' : 'ce';
  var ds = d.ds, key = d.mkey;
  /* 繰り越し・移動で日付が変わっていることがあるので、今ある場所を探し直す */
  var found = null;
  Object.keys(D.pages || {}).forEach(function(x) {
    if (found) return;
    kbArr((D.pages[x] || {})[d.thread]).forEach(function(m) { if (m && String(m.ts || 0) + '_' + String(m.uid || '') === key) found = x; });
  });
  if (!found) { toast('この申し送りは見つかりませんでした（削除された可能性があります）', 'warn'); return; }
  ds = found;
  if (typeof _viewMode !== 'undefined' && _viewMode !== want && typeof setViewMode === 'function') { setViewMode(want); toast((want === 'hd' ? 'HD' : 'CE') + 'の申し送りなので、' + (want === 'hd' ? 'HD' : 'CE') + 'モードに切り替えました', 'ok', 4000); }
  swTab('cal'); openPage(ds);
  setTimeout(function() {
    if (document.getElementById('memo-post-' + key)) dashJump('#memo-post-' + key);
    else toast('申し送りを表示できませんでした', 'warn');
  }, 150);
}
function kbCite(n) {
  if (KB.ag && KB.ag.done) {
    var dt = document.getElementById('kb-ag-how'); if (dt) dt.open = true;
    var ev = document.getElementById('kb-e-' + n); if (!ev) return;
    ev.scrollIntoView({ block: 'center', behavior: 'smooth' });
    ev.classList.add('flash'); setTimeout(function() { ev.classList.remove('flash'); }, 1800);
    return;
  }
  var el = document.getElementById('kb-c-' + n); if (!el) return;
  el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  el.classList.add('flash'); setTimeout(function() { el.classList.remove('flash'); }, 1800);
}

/* --- AIでまとめる --- */
function kbPost(path, body) {
  var url = kbAiUrl();
  if (!url) return Promise.reject(new Error('AIの準備ができていません'));
  if (!(typeof firebase !== 'undefined' && firebase.auth && firebase.auth().currentUser)) return Promise.reject(new Error('ログインし直してください'));
  return firebase.auth().currentUser.getIdToken().then(function(tok) {
    var ctl = new AbortController(), t = setTimeout(function() { ctl.abort(); }, 45000);
    return fetch(url + path, {
      method: 'POST', headers: { 'content-type': 'application/json', 'authorization': 'Bearer ' + tok },
      body: JSON.stringify(body), signal: ctl.signal
    }).then(function(r) {
      clearTimeout(t);
      return r.json().catch(function() { return {}; }).then(function(j) {
        if (!r.ok) { var e = new Error(j.error || ('HTTP ' + r.status)); e.status = r.status; e.code = j.error; throw e; }
        return j;
      });
    }, function(e) { clearTimeout(t); throw e; });
  });
}
function kbAiErrMsg(e) {
  if (!e) return 'AIのまとめを作れませんでした';
  if (e.code === 'limit') return '今日のAIの回数を使い切りました（明日また使えます）。下の記録で確かめてください';
  if (e.code === 'quota' || e.code === 'busy' || e.status === 429) return 'AIが混み合っています。少し待ってからもう一度探してください';
  if (e.code === 'denied' || e.status === 401 || e.status === 403) return 'AIを使う許可を確認できませんでした。ログインし直してください';
  if (e.name === 'AbortError') return 'AIの返事が遅いため打ち切りました';
  if (e.code === 'too_large' || e.code === 'bad_image' || e.code === 'bad_images') return '写真が大きすぎるか、使えない形式です（JPEG・PNG・WebP、1枚およそ500KBまで・4枚まで）';
  if (e.code === 'not_ready') return 'AIの受付が準備中です。管理者に知らせてください';
  if (!navigator.onLine) return 'ネットにつながっていないため、AIは使えません。下の記録をご覧ください';
  return 'AIのまとめを作れませんでした（' + (e.message || e) + '）';
}
/* AIへ送る前の判定の本体。開きっぱなしの古い画面（detectPHIStrict が無い版）が新しい kb.js を読むことがあるので、
   そのときは以前の detectPHI を使い、どちらも無ければ「送らない」に倒す（判定できないものを外へ出さない） */
function kbPhiRed(text) {
  var f = typeof detectPHIStrict === 'function' ? detectPHIStrict : (typeof detectPHI === 'function' ? detectPHI : null);
  if (!f) return true;
  try { return ((f(text) || {}).red || []).length > 0; } catch (e) { return true; }
}
/* 送る根拠の患者情報の確認。伏せ字の後の文で見て、赤が1つでもあれば（氏名も含む）その記録の本文は送らない。
   職員・医師・メーカーの名前は先に伏せ字になっているので、残る氏名の赤は患者の名前の疑いがある
   （2026-12-06 本番777件で数えると、止まるのは5件だけ） */
function kbPhiBad(text) {
  return kbPhiRed(text || '');
}
/* 質問を外へ送ってよいか。伏せ字の後の質問で見て、赤が1つでもあれば（氏名も含む）送らない。
   職員・医師の名前は先に伏せ字になるので、残る赤は患者情報の疑いがある */
function kbPhiQ(q) {
  if (!KB.ctx) KB.ctx = kbMaskCtx(kbNamesFrom(D));
  return kbPhiRed(kbMask(KB.ctx, q));
}
function kbAsk(q) {
  var aiEl = document.getElementById('kb-ai'); if (!aiEl) return;
  if (!KB.ctx) KB.ctx = kbMaskCtx(kbNamesFrom(D));
  if (kbPhiQ(q)) {
    aiEl.innerHTML = '<div class="kb-note">質問に患者さんの情報らしき文字があるため、AIには送りませんでした。下の記録をご覧ください。</div>';
    return;
  }
  if (!KB.ctx) KB.ctx = kbMaskCtx(kbNamesFrom(D));
  var ctx = KB.ctx;   /* 戻すときも同じ名簿を使う（返事を待つ間に名簿が作り直されても、番号がずれないように） */
  var hits = KB.res.hits, payload = kbAskPayload(q, hits, ctx, kbPhiBad);
  aiEl.innerHTML = '<div class="kb-ai"><div class="kb-ai-h">' + (typeof ico === 'function' ? ico('message-circle', 14) : '') + ' AIのまとめ</div><div class="kb-ai-b" style="color:var(--txt3)">まとめています…</div></div>';
  if (typeof usageHit === 'function') usageHit('kb_ai');
  var p = kbIsLocal() ? kbAiMock(payload) : kbPost('/ask', payload);
  p.then(function(res) {
    if (KB.q !== q) return;
    var ok = kbCheckAnswer(res, payload.docs.length);
    if (!ok) { aiEl.innerHTML = '<div class="kb-note">AIの答えに根拠が付いていなかったため表示しません。下の記録をご覧ください。</div>'; return; }
    ok.answer = kbUnmask(ctx, ok.answer);
    KB.ai = ok;
    kbRenderAi();
    kbRenderResults();
  }, function(e) {
    if (KB.q !== q) return;
    aiEl.innerHTML = '<div class="kb-note">' + kbEsc(kbAiErrMsg(e)) + '</div>';
  });
}
function kbRenderAi() {
  var aiEl = document.getElementById('kb-ai'); if (!aiEl || !KB.ai) return;
  var a = KB.ai;
  var body = kbEsc(a.answer).replace(/\[(\d+)\]/g, function(m, n) { return '<span class="kb-cite" onclick="kbCite(' + n + ')">' + n + '</span>'; }).replace(/\n/g, '<br>');
  aiEl.innerHTML = '<div class="kb-ai"><div class="kb-ai-h">' + (typeof ico === 'function' ? ico('message-circle', 14) : '') + ' AIのまとめ <small>番号を押すと根拠の記録へ</small></div>' +
    '<div class="kb-ai-b">' + body + '</div>' +
    '<div class="kb-ai-f">' + (a.none ? '記録に答えが見つからないときは、無理に答えないようにしています。' : 'AIは間違えることがあります。大事なことは根拠の記録で確かめてください。') +
    (kbIsLocal() ? '（プレビューのため、AIは使わず見本を表示しています）' : '職員名・電話番号などは伏せて Google の Gemini に送っています。') + '</div></div>';
}
/* --- AIが道具を使って考える（/agent）。数字は端末の道具が出し、AIは何を調べるかを決めて結論を書く --- */
function kbAgNames() {
  var out = kbNamesFrom(D);
  try { Object.keys(D.shift || {}).forEach(function(ym) { Object.keys(D.shift[ym] || {}).forEach(function(n) { out.push(n); }); }); } catch (e) {}
  return out;
}
function kbAgent(q) {
  var aiEl = document.getElementById('kb-ai'); if (!aiEl) return;
  if (kbPhiQ(q)) { aiEl.innerHTML = '<div class="kb-note">質問に患者さんの情報らしき文字があるため、AIには送りませんでした。下の記録をご覧ください。</div>'; return; }
  var ctx = kbMaskCtx(kbAgNames());
  var ag = KB.ag = { q: q, ctx: ctx, ev: [null], steps: [], done: false, ans: null, err: '' };
  if (typeof usageHit === 'function') usageHit('kb_ai');
  kbEnsureIndex();
  var now = new Date();
  var me = (typeof taskSelfName === 'function') ? taskSelfName() : '';
  var contents = [{ role: 'user', parts: [{ text: '今日は ' + kbYmdOf(now) + '（' + KB_WD[now.getDay()] + '曜）。' + (me ? '質問した人：' + kbAgName(ctx, me) + '。' : '') + '\n【質問】' + kbMask(ctx, q).slice(0, 300) }] }];
  kbAgRender();
  var step = function(i) {
    if (KB.ag !== ag) return;
    var body = { contents: contents, final: i >= KB_AGENT_STEPS - 1 };
    var p = kbIsLocal() ? kbAgentLocal(body).catch(function(e) { if (KB.localAi === true) throw e; ag.mock = true; return kbAgentMock(body, ag); }) : kbPost('/agent', body);
    p.then(function(res) {
      if (KB.ag !== ag) return;
      var parts = kbArr(res && res.parts);
      var calls = parts.filter(function(x) { return x && x.functionCall; }).map(function(x) { return x.functionCall; });
      if (!calls.length) throw { code: 'bad_answer' };
      contents.push({ role: 'model', parts: parts });
      var fin = calls.filter(function(c) { return c.name === 'answer'; })[0];
      if (fin) return kbAgFinish(ag, fin.args);
      if (i >= KB_AGENT_STEPS - 1) throw { code: 'bad_answer' };
      calls.forEach(function(c) { ag.steps.push({ label: kbToolLabel(c.name, kbAgUnmaskArgs(ctx, c.args)), run: true }); });
      kbAgRender();
      var base = ag.steps.length - calls.length;
      return Promise.all(calls.map(function(c, k) {
        return kbRunTool(ag, c.name, kbAgUnmaskArgs(ctx, c.args)).then(function(r) { ag.steps[base + k].run = false; ag.steps[base + k].ns = r.ns; return r; });
      })).then(function(rs) {
        if (KB.ag !== ag) return;
        contents.push({ role: 'user', parts: rs.map(function(r, k) { return { functionResponse: { name: calls[k].name, response: r.masked } }; }) });
        kbAgRender();
        step(i + 1);
      });
    }).catch(function(e) {
      if (KB.ag !== ag) return;
      /* 受付がまだ古い（/agent が無い）ときは、以前の「言い換え→まとめ」で答える */
      if (i === 0 && e && (e.status === 404 || e.code === 'not_found')) { KB.ag = null; kbExpand(q); return; }
      ag.err = (e && e.code === 'bad_answer') ? 'AIが答えをまとめられませんでした。言い方を変えてもう一度聞いてください' : kbAiErrMsg(e);
      ag.done = true; kbAgRender();
    });
  };
  step(0);
}
function kbAgFinish(ag, args) {
  var ok = kbAgCheck(args, ag.ev.length - 1);
  ag.done = true;
  if (!ok) ag.err = 'AIの答えの根拠の番号が合わなかったため表示しません。下の「こう調べました」で確かめてください';
  else { ok.answer = kbUnmask(ag.ctx, ok.answer); ag.ans = ok; }
  kbAgRender();
}
function kbAgRender() {
  var aiEl = document.getElementById('kb-ai'), ag = KB.ag; if (!aiEl || !ag) return;
  var icon = typeof ico === 'function' ? ico('message-circle', 14) : '';
  var steps = '<ol class="kb-steps">' + ag.steps.map(function(s, i) {
    return '<li class="' + (s.run ? 'run' : '') + '"><b>' + (i + 1) + '</b><span>' + kbEsc(s.label) + (s.run ? '…' : '') + '</span></li>';
  }).join('') + '</ol>';
  var h = '<div class="kb-ai"><div class="kb-ai-h">' + icon + ' AIの答え' + (ag.done && ag.ans ? ' <small>番号を押すと根拠へ</small>' : '') + '</div>';
  if (!ag.done) {
    h += '<div class="kb-ai-b" style="color:var(--txt3)">' + (ag.steps.length ? '調べています…' : '何を調べるか考えています…') + '</div>' + steps + '</div>';
    aiEl.innerHTML = h; return;
  }
  if (ag.ans) {
    h += '<div class="kb-ai-b">' + kbCiteChips(kbEsc(ag.ans.answer)).replace(/\n/g, '<br>') + '</div>';
  } else {
    h += '<div class="kb-ai-b" style="color:var(--txt2);font-size:13px">' + kbEsc(ag.err || '答えを作れませんでした') + '</div>';
  }
  if (ag.steps.length) {
    h += '<details class="kb-how" id="kb-ag-how"><summary>こう調べました（' + ag.steps.length + '）</summary>';
    ag.steps.forEach(function(st, i) {
      h += '<ol class="kb-steps" start="' + (i + 1) + '"><li><b>' + (i + 1) + '</b><span>' + kbEsc(st.label) + '</span></li></ol>';
      (st.ns || []).forEach(function(n) { if (ag.ev[n]) h += kbEvHTML(ag.ev[n]); });
      if (st.ns && !st.ns.length) h += '<div class="kb-ev">見つかりませんでした</div>';
    });
    h += '</details>';
  }
  h += '<div class="kb-ai-f">' + (ag.ans && ag.ans.none ? '記録から答えが出せないときは、無理に答えないようにしています。' : '数字は端末が記録から数えたものです。AIの読み違いもあるので、大事なことは根拠で確かめてください。') +
    (kbIsLocal() ? (ag.mock ? '（プレビューのため、AIは使わず見本の手順で動かしています）' : '（プレビュー：手元の中継役から本物の Gemini で答えています）') : '職員名・電話番号などは伏せて Google の Gemini に送っています。') + '</div></div>';
  aiEl.innerHTML = h;
}
/* 根拠1つ分（画面には伏せ字を戻した元の値を出す） */
function kbEvHTML(e) {
  var head = '<div class="kb-ev-h"><span class="kb-no">' + e.n + '</span><span>根拠' + e.n + '</span></div>';
  var b = '';
  if (e.doc) {
    var d = e.doc, k = KB_KIND[d.kind] || {};
    head = '<div class="kb-ev-h"><span class="kb-no">' + e.n + '</span><span class="kb-kind">' + kbEsc(k.n || '') + '</span>' + (d.cat ? '<span>' + kbEsc(d.cat) + '</span>' : '') + (d.ds ? '<span>' + kbEsc(d.ds.replace(/-/g, '/')) + '</span>' : '') + '</div>' +
      (d.title ? '<div class="kb-tt" style="font-size:13px">' + kbEsc(d.title) + '</div>' : '') +
      '<div class="kb-sn" style="font-size:12px">' + kbEsc(d.text.replace(/\s+/g, ' ').slice(0, 140)) + (d.text.length > 140 ? '…' : '') + '</div>' +
      '<div style="text-align:right;margin-top:4px"><button class="btn btn-g btn-sm" type="button" onclick="kbAgOpenDoc(' + e.n + ')">開く</button></div>';
    return '<div class="kb-ev" id="kb-e-' + e.n + '">' + head + b + '</div>';
  }
  var r = e.raw || {};
  if (r.error) b = '<div>' + kbEsc(r.error) + '</div>';
  else if (e.tool === 'count_cases' || e.tool === 'count_work') {
    b = '<div class="tot">合計 ' + r.total + '件' + (r.upcoming ? '（うち明日以降の予定 ' + r.upcoming + '件）' : '') + (r.cancelled ? '（ほかに中止 ' + r.cancelled + '件）' : '') + (r.avg_min ? '・平均 ' + r.avg_min + '分' : '') + (r.total_min ? '・計 ' + Math.round(r.total_min / 6) / 10 + '時間' : '') + '</div>';
    if (r.by_type) b += '<div>' + Object.keys(r.by_type).filter(function(k) { return r.by_type[k]; }).map(function(k) { return kbEsc(k) + ' ' + r.by_type[k]; }).join('・') + '</div>';
    var gs = r.groups || r.special_treatments;
    if (gs && gs.length) b += '<table>' + gs.map(function(g) { return '<tr><td>' + kbEsc(g.key) + '</td><td class="n">' + g.n + '件' + (g.avg_min ? '・' + g.avg_min + '分' : '') + '</td></tr>'; }).join('') + '</table>';
    if (r.note) b += '<div style="color:var(--txt3)">' + kbEsc(r.note) + '</div>';
  } else if (e.tool === 'get_day') {
    if (!r.exists) b = '<div>' + kbEsc(r.note || 'この日の連絡表はありません') + '</div>';
    else {
      b = '<ul>' + (r.duties || []).filter(function(x) { return x.staff; }).slice(0, 12).map(function(x) { return '<li>' + kbEsc(x.slot + '：' + x.staff) + '</li>'; }).join('') +
        (r.cases || []).map(function(c) { return '<li>' + kbEsc(c.kind + ' ' + c.title + (c.time ? '（' + c.time + '）' : '') + (c.staff.length ? ' ' + c.staff.join('・') : '') + (c.cancelled ? ' 中止' : c.done ? ' 終了' : '')) + '</li>'; }).join('') +
        (r.oncall ? '<li>' + kbEsc('OC：' + r.oncall.staff + (r.oncall.done ? '（' + r.oncall.type + '）' : '')) + '</li>' : '') + '</ul>' +
        '<div style="text-align:right;margin-top:4px"><button class="btn btn-g btn-sm" type="button" data-ds="' + kbEsc(e.args.date) + '" onclick="kbOpenDay(this.dataset.ds)">この日の連絡表を開く</button></div>';
    }
  } else if (e.tool === 'get_shift') {
    b = '<ul>' + (r.days || []).slice(0, 31).map(function(d) {
      var t = d.work != null ? d.work : ['CE ' + (d.ce || []).join('・'), (d.hd || []).length ? 'HD ' + d.hd.map(function(x) { return x.staff + (x.role ? '(' + x.role + ')' : ''); }).join('・') : '', (d.oc || []).length ? 'OC ' + d.oc.join('・') : ''].filter(Boolean).join(' / ');
      return '<li>' + kbEsc(d.date + '：' + t) + '</li>';
    }).join('') + '</ul>';
  } else if (e.tool === 'app_help') {
    b = (r.sections || []).map(function(c) { return '<div style="font-weight:700;margin-top:4px">' + kbEsc(c.title) + '</div>' + (c.steps ? '<ul>' + c.steps.map(function(x) { return '<li>' + kbEsc(x) + '</li>'; }).join('') + '</ul>' : '<div>' + kbEsc(c.summary || '') + '</div>'); }).join('') +
      (r.faq || []).map(function(f) { return '<div style="margin-top:4px"><b>Q. ' + kbEsc(f.q) + '</b><br>' + kbEsc(f.a) + '</div>'; }).join('') +
      '<div style="text-align:right;margin-top:4px"><button class="btn btn-g btn-sm" type="button" onclick="swTab(\'guide\')">使い方を開く</button></div>';
  } else if (e.tool === 'get_absences') {
    b = '<table>' + (r.people || []).map(function(p) {
      var t = '休み ' + p.off_days + '日（平日 ' + p.weekday_off + '）' +
        (p.requested ? '・希望 ' + Object.keys(p.requested).map(function(k) { return k + p.requested[k]; }).join('・') : '') +
        (p.sudden_off_dates.length ? '・当日の休 ' + p.sudden_off_dates.map(kbMd).join('、') : '');
      return '<tr><td>' + kbEsc(p.staff) + '</td><td class="n">' + kbEsc(t) + '</td></tr>';   /* 勤務希望の種類はマスタの文字なので必ず逃がす */
    }).join('') + '</table>' +
      '<div style="color:var(--txt3)">' + kbEsc(r.note || '') + '</div>';
  } else if (e.tool === 'get_master') {
    b = '<div>' + r.count + '件：' + kbEsc((r.items || []).slice(0, 40).join('、')) + (r.count > 40 ? '…' : '') + '</div>';
  }
  return '<div class="kb-ev" id="kb-e-' + e.n + '">' + head + b + '</div>';
}
function kbAgOpenDoc(n) {
  var e = KB.ag && KB.ag.ev[n]; if (!e || !e.doc) return;
  var d = e.doc;
  if (d.kind === 'board') return kbJumpBoard(d.id);
  if (d.kind === 'memo' || d.kind === 'hdmemo') return kbJumpMemo(d);
  if (d.kind === 'manual') { if (typeof openSP === 'function') openSP(d.task); return; }
  if (d.kind === 'ocflow' && typeof openOcFlowModal === 'function') openOcFlowModal();
}
/* プレビュー用：手元で tools/kb-agent-eval.mjs --serve を動かしていれば、本物の Gemini で試す（localhost のときだけ）。
   動いていなければ見本の手順（kbAgentMock）に切り替える */
var KB_LOCAL_AI = 'http://127.0.0.1:8787';
function kbAgentLocal(body) {
  if (!(typeof location !== 'undefined' && /^(localhost|127\.0\.0\.1)$/.test(location.hostname))) return Promise.reject(new Error('not local'));
  if (KB.localAi === false) return Promise.reject(new Error('no local ai'));
  /* 横のブラウザは別の番号への問い合わせを止めるので、手元の中継役から開いたとき（8787番）は同じ場所へ送る */
  var base = (location.port === '8787' || location.port === '8080') ? '' : KB_LOCAL_AI;   /* 8080番は --front の入口が回す */
  return fetch(base + '/agent', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(function(r) {
    return r.json().then(function(j) { if (!r.ok) { var e = new Error(j.error || r.status); e.code = j.error; e.status = r.status; throw e; } KB.localAi = true; return j; });
  }, function(e) { if (KB.localAi !== true) KB.localAi = false; throw e; });
}
/* プレビュー用：AIを呼ばず、決まった手順で道具を動かして見本を作る */
function kbAgentMock(body, ag) {
  return new Promise(function(res) {
    setTimeout(function() {
      var last = body.contents[body.contents.length - 1], q = ag.q;
      if (body.contents.length === 1) {
        var cnt = /何件|件数|いくつ|何回|回数|多い|少ない|誰/.test(q), now = new Date();
        var r = kbRange({}, now), a;
        if (/先月/.test(q)) r = kbRange({ from: kbYmdOf(new Date(now.getFullYear(), now.getMonth() - 1, 1)), to: kbYmdOf(new Date(now.getFullYear(), now.getMonth(), 0)) });
        if (/使い方|どうやって|どこ|やり方|方法|できない/.test(q)) a = { name: 'app_help', args: { query: q } };
        else if (cnt && /OC|オンコール/i.test(q)) a = { name: 'count_work', args: { kind: 'oc', from: r.from, to: r.to, group_by: 'staff' } };
        else if (cnt) a = { name: 'count_cases', args: { kind: /カテ/.test(q) ? 'cath' : /オペ|手術/.test(q) ? 'ope' : 'all', robot: /ロボ/.test(q) || undefined, from: r.from, to: r.to, group_by: /誰/.test(q) ? 'staff' : 'procedure' } };
        else a = { name: 'search_records', args: { query: q } };
        return res({ parts: [{ functionCall: a }] });
      }
      var fr = last.parts[0].functionResponse, rr = fr.response, txt;
      if (fr.name === 'app_help') txt = '（見本）使い方の「' + ((rr.sections || [])[0] || {}).title + '」が近い項目です [' + rr.n + ']。';
      else if (fr.name === 'search_records') txt = rr.results.length ? '（見本）いちばん近い記録はこちらです。' + rr.results[0].text.replace(/\s+/g, ' ').slice(0, 60) + '… [' + rr.results[0].n + ']' : '（見本）記録が見つかりませんでした。';
      else txt = '（見本）' + rr.period + 'は合計 ' + rr.total + '件でした [' + rr.n + ']。' + (rr.groups && rr.groups[0] ? 'いちばん多いのは「' + rr.groups[0].key + '」の ' + rr.groups[0].n + '件です [' + rr.n + ']。' : '');
      res({ parts: [{ functionCall: { name: 'answer', args: { text: txt, cites: [], none: false } } }] });
    }, 500);
  });
}
/* プレビュー用：AIを呼ばず、1件目の抜き出しで見本を作る */
function kbAiMock(payload) {
  return new Promise(function(res) {
    setTimeout(function() {
      var d = payload.docs[0];
      res(d ? { answer: '（見本）' + d.text.replace(/\s+/g, ' ').slice(0, 80) + '… [1]', cites: [1], none: false } : { answer: '記載が見つかりませんでした。', cites: [], none: true });
    }, 600);
  });
}

/* --- 写真を文字にする（掲示板の投稿） --- */
function kbModal(html) {
  kbModalClose();
  var ov = document.createElement('div'); ov.className = 'ov'; ov.id = 'kb-md-ov';
  ov.innerHTML = '<div class="md kb-ocr" style="max-width:560px">' + html + '</div>';
  ov.addEventListener('click', function(e) { if (e.target === ov) kbModalClose(); });
  document.body.appendChild(ov);
  return ov;
}
function kbModalClose() { var o = document.getElementById('kb-md-ov'); if (o) o.remove(); }
function kbOcrStart(postId) {
  kbCss();
  var p = _boardData[postId];
  if (!p) { toast('投稿が見つかりません', 'warn'); return; }
  if (!(currentUser && (p.uid === currentUser.uid || (typeof adminLike === 'function' && adminLike())))) { toast('写真を文字にできるのは、投稿した人と管理者だけです', 'warn'); return; }
  if (typeof _offlineMode !== 'undefined' && _offlineMode) { toast('災害モード中は使えません', 'warn'); return; }
  var meds = kbArr(p.media).filter(function(m) { return m && m.url; });
  if (!meds.length) { toast('この投稿に写真がありません', 'warn'); return; }
  KB.ocrId = postId;
  kbLoadImgs().then(function() {
    var cur = KB.imgs[postId];
    if (cur && cur.t) kbOcrEdit(cur.t, true);
    else kbOcrIntro(meds.length);
  });
}
function kbOcrIntro(n) {
  kbModal('<div class="mt" style="margin-bottom:8px">📝 写真を文字にする</div>' +
    '<div style="font-size:13px;line-height:1.7">この投稿の写真' + n + '枚を Google の AI（Gemini・無料枠）に送り、写っている文字や手順を書き起こします。書き起こした文はナレッジの検索とAIのまとめに使います。</div>' +
    '<div class="kb-note" style="margin-top:8px">無料枠のため、送った写真は Google の改善に使われ、人が見ることがあります。</div>' +
    '<label class="kb-ok"><input type="checkbox" id="kb-ocr-ok" onchange="document.getElementById(\'kb-ocr-go\').disabled=!this.checked"> 写真に患者さんの名前・ID・顔・モニター画面などが写っていないことを確かめました</label>' +
    '<div class="mf" style="display:flex;justify-content:flex-end;gap:8px"><button class="btn btn-g" type="button" onclick="kbModalClose()">やめる</button>' +
    '<button class="btn btn-p" type="button" id="kb-ocr-go" disabled onclick="kbOcrRun()">AIで文字にする</button></div>');
}
function kbOcrImages(p) {
  var meds = kbArr(p.media).filter(function(m) { return m && m.url; }).slice(0, 4);
  return Promise.all(meds.map(function(m) {
    var u = String(m.url);
    if (u.indexOf('data:image/') === 0) return u;
    var id = (typeof mediaRefId === 'function') ? mediaRefId(m) : (u.indexOf('media:') === 0 ? u.slice(6) : '');
    if (id && typeof mediaLoad === 'function') return mediaLoad(id);
    if (/^https:\/\//.test(u)) return fetch(u).then(function(r) { return r.blob(); }).then(function(b) {
      return new Promise(function(res) { var fr = new FileReader(); fr.onload = function() { res(fr.result); }; fr.onerror = function() { res(null); }; fr.readAsDataURL(b); });
    }).catch(function() { return null; });
    return null;
  })).then(function(list) { return list.filter(function(x) { return x && /^data:image\/(jpeg|png|webp);base64,/.test(x); }); });
}
function kbOcrRun() {
  var p = _boardData[KB.ocrId]; if (!p) return;
  var btn = document.getElementById('kb-ocr-go'); if (btn) { btn.disabled = true; btn.textContent = '書き起こしています…'; }
  kbOcrImages(p).then(function(imgs) {
    if (!imgs.length) throw new Error('写真を読み込めませんでした');
    if (kbIsLocal()) return { text: '（プレビューの見本）写真の文字がここに入ります。' };
    return kbPost('/ocr', { images: imgs });
  }).then(function(r) {
    kbOcrEdit(String((r && r.text) || '').trim(), false);
  }, function(e) {
    if (btn) { btn.disabled = false; btn.textContent = 'AIで文字にする'; }
    toast(kbAiErrMsg(e), 'err', 6000);
  });
}
function kbOcrEdit(text, existing) {
  kbModal('<div class="mt" style="margin-bottom:8px">📝 写真の文字' + (existing ? '（保存済み）' : '') + '</div>' +
    '<div style="font-size:12px;color:var(--txt2);margin-bottom:6px">間違いを直してから保存してください。保存するとナレッジで探せるようになります。</div>' +
    '<textarea id="kb-ocr-t" maxlength="4000">' + kbEsc(text) + '</textarea>' +
    '<div class="mf" style="display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px;margin-top:10px">' +
    (existing ? '<button class="btn btn-d" type="button" onclick="kbOcrDelete()">消す</button><button class="btn btn-g" type="button" onclick="kbOcrIntro(1)">AIでやり直す</button>' : '') +
    '<button class="btn btn-g" type="button" onclick="kbModalClose()">やめる</button><button class="btn btn-p" type="button" onclick="kbOcrSave()">保存</button></div>');
}
function kbOcrSave() {
  var ta = document.getElementById('kb-ocr-t'); if (!ta) return;
  var t = ta.value.trim().slice(0, 4000), id = KB.ocrId;
  if (!t) { toast('文字が空です', 'warn'); return; }
  if (!KB.ctx) KB.ctx = kbMaskCtx(kbNamesFrom(D));
  if (kbPhiBad(kbMask(KB.ctx, t))) { toast('患者さんの情報らしき文字があるため保存できません。その部分を消してください', 'warn', 6000); return; }
  var rec = { t: t, ts: Date.now(), uid: currentUser ? currentUser.uid : '' };
  function done() { KB.imgs[id] = rec; KB.dirty = true; kbModalClose(); toast('写真の文字を保存しました', 'ok'); if (typeof writeLog === 'function') writeLog('写真の書き起こし', '掲示板の投稿の写真を文字にした'); kbOnData(); }
  if (kbIsLocal()) {
    var all = {}; try { all = JSON.parse(localStorage.getItem('ce2_kbimg_pv') || '{}') || {}; } catch (e) {}
    all[id] = rec; try { localStorage.setItem('ce2_kbimg_pv', JSON.stringify(all)); } catch (e) {}
    done(); return;
  }
  fbDB.ref('/kb/img/' + id).set({ t: t, ts: firebase.database.ServerValue.TIMESTAMP, uid: currentUser.uid }).then(done, function(e) {
    toast(/PERMISSION/i.test(String(e && e.code || e)) ? 'サーバー側の準備（ルールの反映）がまだのため保存できませんでした' : '保存できませんでした：' + (e.message || e), 'err', 7000);
  });
}
function kbOcrDelete() {
  var id = KB.ocrId;
  if (!confirm('この投稿の写真の文字を消しますか？（写真そのものは消えません）')) return;
  function done() { delete KB.imgs[id]; KB.dirty = true; kbModalClose(); toast('写真の文字を消しました', 'ok'); }
  if (kbIsLocal()) {
    var all = {}; try { all = JSON.parse(localStorage.getItem('ce2_kbimg_pv') || '{}') || {}; } catch (e) {}
    delete all[id]; try { localStorage.setItem('ce2_kbimg_pv', JSON.stringify(all)); } catch (e) {}
    done(); return;
  }
  fbDB.ref('/kb/img/' + id).remove().then(done, function(e) { toast('消せませんでした：' + (e.message || e), 'err'); });
}
