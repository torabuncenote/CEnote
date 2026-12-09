/* ===== 液体ガラス（見た目「液体ガラス」専用の描画）=====
   見た目で「液体ガラス」を選んだ端末だけが読み込む（index.html の lookLoadGlass）。試験ページ tools/glass-test.html も同じものを使う。

   作り：画面に固定した描画面（canvas）1枚に、背景（こちらで描く光の模様）と、その上に乗るガラスの板を WebGL で描く。
   板は「.lg」の付いた要素。中身（文字・ボタン）はふつうの要素のまま上に乗り、描画面は板の位置と角の丸みだけを受け取る。
   板の下にあるのは自分で描いた背景だけなので、板の縁で背景が曲がる（屈折）。板の下の文字までは曲げない。

   重い端末では自動で軽くする：まず色ずれ（分光）をやめ → 描く細かさを下げ → それでも遅ければ CSS のすりガラスに切り替える。
   WebGL が無い・「透明度を下げる」設定・描画面が失われたときも CSS のすりガラスにする。
   どちらで描いているかは <html data-glass="webgl|css"> に出す（CSS はこれで板の塗りを変える）。
   中身の上に浮く板（画面下の帯など）は、下を流れる文字までは曲げられない。そういう板は CSS のぼかし（backdrop-filter）と白で下を隠すこと。
   描画面は z-index:-1（ふつうの中身より後ろ）。その上に地の色を塗った要素があると隠れるので、見た目「液体ガラス」では地を透明にすること。
   背景は CSS でも使えるよう、--lg-bg（グラデーションの重ね）にも書く。 */
(function () {
  'use strict';
  var G = window.CENOTE_GLASS = {};
  /* 背景の一覧。id は端末に保存する名前なので変えないこと。dk＝ダーク用 */
  G.BGS = [
    { id: 'marble', n: 'マーブル', d: '灰と砂色の丸。落ち着いている' },
    { id: 'bloomw', n: 'ブルーム・暖', d: '右上から白い光がにじむ。朝の窓辺' },
    { id: 'bloomc', n: 'ブルーム・寒', d: '青みの光の玉。清潔な感じ' },
    { id: 'beams', n: '光の筋', d: '斜めに差す光の帯。ブラインド越し' },
    { id: 'water', n: '水面のゆらぎ', d: 'プールの底のような光の網' },
    { id: 'night', n: '夜のブルーム', d: '暗い地に青と琥珀の光', dk: true }
  ];
  G.DEF_BG = 'bloomw';
  var MAXN = 24;          /* 一度に描く板の数の上限（画面に見えている分だけ数える） */
  var SLOW_MS = 24;       /* 1回の描画がこれより遅ければ一段軽くする */
  var SAMPLE_N = 8;       /* 何回分の平均で判定するか */
  var DPR_MAX = 2;        /* 描く細かさの上限（端末の画素密度がこれより高くても上げない） */
  var PIX_MAX = 3.2e6;    /* 描画面の画素数の上限（大きな画面のPCで重くならないように） */

  /* CSS のすりガラスのときの背景（WebGL の模様をグラデーションで近づけたもの） */
  var CSS_BG = {
    marble: 'radial-gradient(circle at 78% 14%,#8a919d 0 9%,transparent 22%),radial-gradient(circle at 12% 52%,#9aa3ae 0 11%,transparent 26%),radial-gradient(circle at 75% 82%,#c2bab0 0 12%,transparent 28%),linear-gradient(#eceef0,#e2e4e8)',
    bloomw: 'radial-gradient(circle at 85% 8%,#fff8ee 0,rgba(255,248,238,.6) 14%,transparent 38%),radial-gradient(circle at 10% 50%,rgba(255,246,232,.75) 0,transparent 26%),radial-gradient(circle at 70% 84%,rgba(255,246,236,.7) 0,transparent 30%),linear-gradient(#ccc9c6,#b3b3b8)',
    bloomc: 'radial-gradient(circle at 18% 16%,rgba(246,250,255,.85) 0,transparent 28%),radial-gradient(circle at 82% 45%,rgba(240,246,255,.8) 0,transparent 32%),radial-gradient(circle at 28% 76%,rgba(240,246,255,.7) 0,transparent 24%),linear-gradient(#bcc4cf,#a8b2c1)',
    beams: 'repeating-linear-gradient(118deg,rgba(255,255,255,0) 0 40px,rgba(255,255,255,.35) 60px,rgba(255,255,255,0) 90px 150px),linear-gradient(#b9b9bd,#cdcdd0)',
    water: 'radial-gradient(circle at 80% 14%,rgba(255,255,255,.6) 0,transparent 30%),linear-gradient(#a8b2bd,#b9c4cc)',
    night: 'radial-gradient(circle at 84% 12%,rgba(40,90,190,.55) 0,transparent 30%),radial-gradient(circle at 12% 52%,rgba(170,100,30,.45) 0,transparent 28%),radial-gradient(circle at 76% 84%,rgba(70,50,160,.5) 0,transparent 30%),linear-gradient(#0f1219,#0a0c11)'
  };
  var MODE_NO = { marble: 0, bloomw: 1, bloomc: 2, beams: 3, water: 4, night: 5 };

  var VS = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
  /* 背景は幅390・高さ700の区画で設計し、画面の幅に合わせて拡大する（PCの広い画面でも光の玉が小さくなりすぎない）。
     縦は700ごとに上下を折り返して繰り返す（折り返すので区画の境目で模様が切れない。左右の入れ替えだと境目に段ができた）。off はスクロールに少しだけ付いてくる量（奥行き） */
  var FS = [
    'precision highp float;',
    'uniform vec2 res;uniform float dpr;uniform float k;uniform float off;uniform vec4 R[' + MAXN + '];uniform float RR[' + MAXN + '];uniform int N;uniform int M;uniform int Q;',
    'float bl(vec2 p,vec2 c,float r){float d=length(p-c)/r;return exp(-d*d*1.4);}',
    'float bs(vec2 p,vec2 c,float r){return smoothstep(r+14.,r-14.,length(p-c));}',
    'vec3 glow(vec2 p,vec2 c,float core,float halo,vec3 col){float d=length(p-c);return col*(exp(-d*d/(core*core))*.9+exp(-d/halo)*.45);}',
    'vec3 bg(vec2 s){vec2 p=s/k+vec2(0.,off);float t=floor(p.y/700.);vec2 q=vec2(p.x,mod(p.y,700.));if(mod(t,2.)>.5)q.y=700.-q.y;float y=q.y/700.;',
    ' if(M==0){vec3 c=vec3(.925,.929,.937);c=mix(c,vec3(.800,.827,.860),bl(q,vec2(36.,210.),200.));c=mix(c,vec3(.866,.843,.808),bl(q,vec2(370.,420.),200.));',
    '  c=mix(c,vec3(.540,.570,.615),bs(q,vec2(330.,110.),70.)*.85);c=mix(c,vec3(.600,.640,.690),bs(q,vec2(50.,380.),86.)*.75);c=mix(c,vec3(.760,.730,.690),bs(q,vec2(320.,600.),96.)*.8);return c;}',
    ' if(M==1){vec3 c=mix(vec3(.80,.79,.78),vec3(.70,.70,.72),y);c+=glow(q,vec2(340.,80.),86.,150.,vec3(.30,.27,.22));c+=glow(q,vec2(50.,370.),56.,88.,vec3(.22,.19,.15));',
    '  c+=glow(q,vec2(290.,590.),70.,112.,vec3(.20,.18,.16));c+=glow(q,vec2(150.,220.),30.,50.,vec3(.18,.16,.13));return c;}',
    ' if(M==2){vec3 c=mix(vec3(.74,.77,.81),vec3(.66,.70,.76),y);c+=glow(q,vec2(76.,124.),70.,112.,vec3(.22,.26,.30));c+=glow(q,vec2(326.,320.),86.,138.,vec3(.20,.24,.30));',
    '  c+=glow(q,vec2(114.,530.),50.,88.,vec3(.20,.23,.27));c+=glow(q,vec2(250.,170.),22.,38.,vec3(.20,.22,.24));return c;}',
    ' if(M==3){vec3 c=mix(vec3(.72,.72,.74),vec3(.80,.80,.81),y);vec2 d=normalize(vec2(.55,1.));float u=dot(q,vec2(d.y,-d.x));float b=0.;',
    '  b+=smoothstep(30.,0.,abs(u+50.))*.8;b+=smoothstep(16.,0.,abs(u-38.))*.6;b+=smoothstep(48.,0.,abs(u-150.))*.7;b+=smoothstep(12.,0.,abs(u-220.))*.5;b+=smoothstep(26.,0.,abs(u+160.))*.6;',
    '  c+=vec3(.30,.29,.27)*b*exp(-length(q-vec2(-20.,-40.))/640.);c+=glow(q,vec2(12.,-12.),100.,170.,vec3(.25,.24,.22));return c;}',
    ' if(M==4){vec2 a=q/46.;float v1=sin(a.x+1.7*sin(a.y*.8+.3))+sin(a.y*1.1+1.5*sin(a.x*.9));vec2 r=q/28.+vec2(3.,7.);float v2=sin(r.x+1.6*sin(r.y*.9))+sin(r.y+1.4*sin(r.x*1.2+1.));',
    '  float w=pow(1.-clamp(abs(v1)*.55,0.,1.),9.)*.8+pow(1.-clamp(abs(v2)*.6,0.,1.),12.)*.5;vec3 c=mix(vec3(.64,.69,.74),vec3(.72,.77,.80),y)+vec3(.30,.32,.32)*w;c+=glow(q,vec2(310.,100.),76.,124.,vec3(.12,.13,.13));return c;}',
    ' vec3 c=mix(vec3(.06,.07,.10),vec3(.04,.05,.07),y);c+=glow(q,vec2(326.,90.),76.,124.,vec3(.10,.22,.45));c+=glow(q,vec2(50.,380.),70.,112.,vec3(.40,.24,.08));',
    ' c+=glow(q,vec2(300.,600.),76.,124.,vec3(.16,.12,.38));c+=glow(q,vec2(188.,224.),26.,42.,vec3(.20,.25,.35));return c;}',
    'vec3 fb(vec2 p){vec3 s=vec3(0.);for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)s+=bg(p+vec2(float(x),float(y))*5.);return s/9.;}',
    'float sd(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}',
    'void main(){vec2 p=vec2(gl_FragCoord.x,res.y*dpr-gl_FragCoord.y)/dpr;vec3 col=bg(p);bool dk=M==5;',
    ' for(int i=0;i<' + MAXN + ';i++){if(i>=N)break;vec4 r=R[i];float d=sd(p-r.xy-vec2(0.,8.),r.zw,RR[i]);col*=1.-(dk?.25:.07)*smoothstep(16.,-4.,d);}',
    ' for(int i=0;i<' + MAXN + ';i++){if(i>=N)break;vec4 r=R[i];vec2 q=p-r.xy;float d=sd(q,r.zw,RR[i]);if(d<1.){',
    '  vec2 e=vec2(.5,0.);vec2 n=normalize(vec2(sd(q+e.xy,r.zw,RR[i])-sd(q-e.xy,r.zw,RR[i]),sd(q+e.yx,r.zw,RR[i])-sd(q-e.yx,r.zw,RR[i]))+1e-5);',
    '  float ed=clamp(1.+d/20.,0.,1.);vec2 o=-n*pow(ed,2.4)*34.;vec3 g;',
    '  if(Q>0){g=vec3(fb(p+o*1.12).r,fb(p+o).g,fb(p+o*.88).b);}else{g=fb(p+o);}',
    '  g=dk?mix(g,vec3(.55,.60,.70),.10):mix(g,vec3(1.),.30);',
    '  float lt=dot(n,normalize(vec2(-1.,-1.3)));float rim=smoothstep(-3.,0.,d);',
    '  g+=(dk?.5:1.)*(rim*(.18+.55*max(lt,0.))+rim*.12*max(-lt,0.));g+=pow(ed,5.)*(dk?.05:.10);',
    '  col=mix(col,g,smoothstep(.75,-.75,d));}}',
    ' col=col/(1.+max(col-1.,0.));gl_FragColor=vec4(col,1.);}'
  ].join('\n');

  var st = {
    on: false, mode: '', reason: '', bg: G.DEF_BG, dark: false, sel: '.lg',
    cv: null, gl: null, pr: null, u: {}, q: 1, scale: 1, raf: 0, sig: '',
    samples: [], avg: 0, frames: 0, mo: null, poll: 0, renderer: '', moving: false, mvTO: 0, holdUntil: 0
  };
  G.status = function () {
    return { mode: st.mode, reason: st.reason, avgMs: Math.round(st.avg * 10) / 10, quality: st.q, scale: st.scale,
      dpr: Math.round(curDpr() * 100) / 100, frames: st.frames, panels: st.lastN || 0, renderer: st.renderer, bg: st.bg, dark: st.dark };
  };
  G.bgId = function (id) { return CSS_BG[id] ? id : G.DEF_BG; };
  G.cssBg = function (id, dark) { return CSS_BG[dark ? 'night' : G.bgId(id)]; };

  function curDpr() {
    var d = Math.min(window.devicePixelRatio || 1, DPR_MAX) * st.scale;
    var px = innerWidth * innerHeight * d * d;
    if (px > PIX_MAX) d = Math.sqrt(PIX_MAX / (innerWidth * innerHeight));
    return Math.max(d, 0.5);
  }
  function setRootBg() {
    document.documentElement.style.setProperty('--lg-bg', G.cssBg(st.bg, st.dark));
  }
  function toCss(reason) {
    st.mode = 'css'; st.reason = reason || '';
    document.documentElement.setAttribute('data-glass', 'css');
    teardownGl();
    setRootBg();
    if (G.onChange) try { G.onChange(G.status()); } catch (e) {}
  }
  function teardownGl() {
    if (st.raf) cancelAnimationFrame(st.raf); st.raf = 0;
    if (st.cv && st.cv.parentNode) st.cv.parentNode.removeChild(st.cv);
    st.cv = null; st.gl = null; st.pr = null; st.u = {};
  }
  function initGl() {
    var cv = document.createElement('canvas');
    cv.className = 'lg-canvas';
    cv.setAttribute('aria-hidden', 'true');
    cv.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;z-index:-1;pointer-events:none;display:block';
    var gl = null;
    try { gl = cv.getContext('webgl', { antialias: false, alpha: false, depth: false, stencil: false, preserveDrawingBuffer: false, powerPreference: 'low-power' }); } catch (e) {}
    if (!gl) return 'WebGLが使えない端末';
    var sh = function (t, s) { var o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return gl.getShaderParameter(o, gl.COMPILE_STATUS) ? o : null; };
    var vs = sh(gl.VERTEX_SHADER, VS), fs = sh(gl.FRAGMENT_SHADER, FS);
    if (!vs || !fs) return '描画の準備に失敗';
    var pr = gl.createProgram(); gl.attachShader(pr, vs); gl.attachShader(pr, fs); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return '描画の準備に失敗';
    gl.useProgram(pr);
    var b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    var a = gl.getAttribLocation(pr, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    ['res', 'dpr', 'k', 'off', 'R', 'RR', 'N', 'M', 'Q'].forEach(function (n) { st.u[n] = gl.getUniformLocation(pr, n); });
    try { var dbg = gl.getExtension('WEBGL_debug_renderer_info'); st.renderer = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : ''; } catch (e) {}
    cv.addEventListener('webglcontextlost', function (e) { e.preventDefault(); toCss('描画面が失われた'); });
    document.body.insertBefore(cv, document.body.firstChild);
    st.cv = cv; st.gl = gl; st.pr = pr;
    return '';
  }
  /* 角の丸み：data-r があればそれ、無ければ CSS の border-radius。zoom の中の要素は見た目の倍率を掛ける */
  function radiusOf(el, rect) {
    var r = el.getAttribute('data-r');
    if (r == null) { r = el._lgR; if (r == null) { r = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0; el._lgR = r; } }
    var z = el.offsetWidth ? rect.width / el.offsetWidth : 1;
    return Math.min(+r * z, rect.width / 2, rect.height / 2);
  }
  function collect() {
    if (st.moving) return []; /* 動いている間は板を描かない（下の「動いている間」を参照） */
    var els = document.querySelectorAll(st.sel), out = [], H = innerHeight, W = innerWidth;
    for (var i = 0; i < els.length && out.length < MAXN; i++) {
      var el = els[i]; if (!el.offsetParent && getComputedStyle(el).position !== 'fixed') continue;
      var b = el.getBoundingClientRect();
      if (b.bottom < -30 || b.top > H + 30 || b.right < -30 || b.left > W + 30 || b.width < 4 || b.height < 4) continue;
      out.push([b.left + b.width / 2, b.top + b.height / 2, b.width / 2, b.height / 2, radiusOf(el, b)]);
    }
    return out;
  }
  function draw(force) {
    st.raf = 0;
    if (!st.on || st.mode !== 'webgl' || !st.gl) return;
    var gl = st.gl, W = innerWidth, H = innerHeight, d = curDpr();
    var list = collect(), off = (window.scrollY || 0) * 0.12;
    var sig = W + 'x' + H + '|' + d + '|' + st.q + '|' + st.bg + st.dark + st.moving + '|' + Math.round(off) + '|' + list.map(function (x) { return x.map(function (v) { return Math.round(v); }).join(','); }).join(';');
    if (!force && sig === st.sig) return;
    st.sig = sig; st.lastN = list.length;
    var cw = Math.round(W * d), ch = Math.round(H * d);
    if (st.cv.width !== cw || st.cv.height !== ch) { st.cv.width = cw; st.cv.height = ch; }
    var R = new Float32Array(MAXN * 4), RR = new Float32Array(MAXN);
    list.forEach(function (x, i) { R[i * 4] = x[0]; R[i * 4 + 1] = x[1]; R[i * 4 + 2] = x[2]; R[i * 4 + 3] = x[3]; RR[i] = x[4]; });
    var t0 = performance.now();
    gl.uniform2f(st.u.res, W, H); gl.uniform1f(st.u.dpr, d); gl.uniform1f(st.u.k, Math.max(1, W / 390));
    gl.uniform1f(st.u.off, off);
    gl.uniform4fv(st.u.R, R); gl.uniform1fv(st.u.RR, RR); gl.uniform1i(st.u.N, list.length);
    gl.uniform1i(st.u.M, st.dark ? 5 : MODE_NO[st.bg]); gl.uniform1i(st.u.Q, st.q);
    gl.viewport(0, 0, cw, ch); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    /* 実際の重さを測るため、最初の何回かだけ描き終わるまで待つ（ずっと待つとそれ自体が重いので、判定が済んだらやめる） */
    if (st.samples.length < SAMPLE_N) {
      var px = new Uint8Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      st.samples.push(performance.now() - t0);
      if (st.samples.length === SAMPLE_N) judge();
      else { st.sig = ''; st.raf = requestAnimationFrame(function () { draw(false); }); } /* 測り終えるまでは同じ位置でも描き続ける */
    }
    st.frames++;
  }
  /* 重さの判定：遅ければ一段ずつ軽くして測り直す。最後は CSS のすりガラス */
  function judge() {
    var s = st.samples.slice().sort(function (a, b) { return a - b; });
    st.avg = s[Math.floor(s.length / 2)]; /* 真ん中の値（たまたま1回だけ遅いのに引きずられない） */
    if (st.avg <= SLOW_MS) { if (G.onChange) try { G.onChange(G.status()); } catch (e) {} return; }
    if (st.q > 0) { st.q = 0; }
    else if (st.scale > 0.6) { st.scale = st.scale > 0.8 ? 0.75 : 0.6; }
    else { toCss('描画が遅い端末（' + Math.round(st.avg) + 'ms）'); return; }
    st.samples = []; request(true);
    if (G.onChange) try { G.onChange(G.status()); } catch (e) {}
  }
  function request(force) {
    if (!st.on || st.mode !== 'webgl') return;
    if (force) st.sig = '';
    if (!st.raf) st.raf = requestAnimationFrame(function () { draw(false); });
  }
  G.redraw = function () { request(true); };
  function onAny() { request(false); }
  /* 動いている間（スクロール・開くときの動き）は板を描かず、CSS の半透明の板に任せる。
     描画面は中身より1〜2コマ遅れて描かれるので、動いている最中に板を描くと元の位置に「影」が残って見えるため（2026-12-09 本人指摘）。
     止まって MOVE_IDLE ms たったら、止まった位置で描き直す。<html data-glass-moving> が CSS への合図 */
  var MOVE_IDLE = 140;
  function setMoving(on) {
    if (st.moving === on) return;
    st.moving = on;
    if (on) document.documentElement.setAttribute('data-glass-moving', '');
    else document.documentElement.removeAttribute('data-glass-moving');
    request(true);
  }
  function settleLater(ms) {
    clearTimeout(st.mvTO);
    st.mvTO = setTimeout(function () {
      var left = st.holdUntil - Date.now();
      if (left > 0) { settleLater(left); return; }
      setMoving(false);
    }, ms);
  }
  function onScroll() {
    if (st.mode === 'webgl') { setMoving(true); settleLater(MOVE_IDLE); }
    request(false);
  }
  /* 板が動く間（開くときの動きなど）だけ板を描かないでおく。ms 後に止まった位置で描き直す */
  G.hold = function (ms) {
    if (!st.on || st.mode !== 'webgl') return;
    st.holdUntil = Math.max(st.holdUntil, Date.now() + (ms || 0));
    setMoving(true); settleLater(MOVE_IDLE);
  };

  /* opts: { bg, dark, sel, forceCss } */
  G.start = function (opts) {
    opts = opts || {};
    if (st.on) G.stop();
    st.on = true; st.bg = G.bgId(opts.bg); st.dark = !!opts.dark; st.sel = opts.sel || '.lg';
    st.q = 1; st.scale = 1; st.samples = []; st.avg = 0; st.frames = 0; st.sig = '';
    setRootBg();
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-transparency: reduce)').matches;
    if (opts.forceCss || reduce) { toCss(opts.forceCss ? '手動' : '「透明度を下げる」設定'); }
    else {
      var why = initGl();
      if (why) { toCss(why); }
      else { st.mode = 'webgl'; st.reason = ''; document.documentElement.setAttribute('data-glass', 'webgl'); request(true); }
    }
    window.addEventListener('scroll', onScroll, { capture: true, passive: true });
    window.addEventListener('resize', onAny, { passive: true });
    /* 中身が描き直されたとき（受信・開閉）にも板の位置を取り直す。毎回は重いので次の描画にまとめる */
    st.mo = new MutationObserver(onAny);
    st.mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'] });
    /* 動きのある開閉（transition）の途中も追えるよう、念のため少し間をあけて見直す（同じ位置なら描かない） */
    st.poll = setInterval(onAny, 400);
    if (G.onChange) try { G.onChange(G.status()); } catch (e) {}
  };
  G.stop = function () {
    st.on = false;
    window.removeEventListener('scroll', onScroll, { capture: true });
    clearTimeout(st.mvTO); st.moving = false; st.holdUntil = 0; document.documentElement.removeAttribute('data-glass-moving');
    window.removeEventListener('resize', onAny);
    if (st.mo) st.mo.disconnect(); st.mo = null;
    if (st.poll) clearInterval(st.poll); st.poll = 0;
    teardownGl();
    st.mode = ''; document.documentElement.removeAttribute('data-glass');
    document.documentElement.style.removeProperty('--lg-bg');
  };
  G.setBg = function (id) { st.bg = G.bgId(id); setRootBg(); request(true); };
  G.setDark = function (dk) { st.dark = !!dk; setRootBg(); request(true); };
  /* 重さを測り直す（試験ページの「測り直す」） */
  G.remeasure = function () { if (st.mode !== 'webgl') return; st.q = 1; st.scale = 1; st.samples = []; request(true); };
})();
