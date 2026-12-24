// Contagem regressiva e festa da virada na landing (public/about.html), igual à do app
// (components/shell/CelebrationOverlay.tsx + utils/celebration.ts — tests/landing/celebration.test.ts confere as duas).
// Horário de São Paulo: contagem 15 → 1 nos 15 s antes de 25/12/2026 00:00 e de 01/01/2027 00:00
// e, na virada, 30 s de animação. Fica por cima da página sem bloquear cliques; só o ✕ recebe toque.
// Para conferir: /?data=2026-12-24T23:59:40 (usa o relógio simulado de /seasonal.js).
(function (w) {
  var COUNTDOWN_MS = 15000, PARTY_MS = 30000;
  var CELEBRATIONS = [
    { kind: 'christmas', target: Date.parse('2026-12-25T00:00:00-03:00') },
    { kind: 'new-year', target: Date.parse('2027-01-01T00:00:00-03:00') }
  ];
  var TEXT = {
    christmas: { label: 'O Natal chega em', title: 'Feliz Natal!', sub: 'Boas festas!' },
    'new-year': { label: '2027 chega em', title: 'Feliz 2027!', sub: 'Um ótimo ano novo!' }
  };

  function phaseAt(ms) {
    for (var i = 0; i < CELEBRATIONS.length; i++) {
      var c = CELEBRATIONS[i];
      if (ms >= c.target - COUNTDOWN_MS && ms < c.target) {
        return { kind: c.kind, target: c.target, phase: 'countdown', seconds: Math.ceil((c.target - ms) / 1000) };
      }
      if (ms >= c.target && ms < c.target + PARTY_MS) {
        return { kind: c.kind, target: c.target, phase: 'party', elapsedMs: ms - c.target };
      }
    }
    return null;
  }
  function msUntilNext(ms) {
    for (var i = 0; i < CELEBRATIONS.length; i++) {
      var start = CELEBRATIONS[i].target - COUNTDOWN_MS;
      if (start > ms) return start - ms;
    }
    return null;
  }

  w.SigesCelebration = { phaseAt: phaseAt, msUntilNext: msUntilNext };
  var doc = w.document;
  if (!doc) return;

  function now() { return w.SigesSeason && w.SigesSeason.now ? w.SigesSeason.now() : Date.now(); }
  var still = !!(w.matchMedia && w.matchMedia('(prefers-reduced-motion: reduce)').matches);

  var CSS = [
    '.cel{position:fixed;inset:0;z-index:2147483000;pointer-events:none;overflow:hidden;font-family:inherit}',
    '.cel-x{pointer-events:auto;position:absolute;right:12px;top:calc(env(safe-area-inset-top,0px) + 12px);width:40px;height:40px;border:0;border-radius:50%;background:rgba(0,0,0,.45);color:#fff;font-size:20px;line-height:1;cursor:pointer}',
    '.cel-center{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;padding:0 24px}',
    '.cel-disc{width:min(70vw,18rem);height:min(70vw,18rem);border-radius:50%;display:flex;flex-direction:column;align-items:center;justify-content:center;box-shadow:0 0 60px rgba(0,0,0,.35);color:#fff}',
    '.cel-christmas .cel-disc{background:radial-gradient(circle,rgba(20,102,74,.92),rgba(14,74,54,.85))}',
    '.cel-new-year .cel-disc{background:radial-gradient(circle,rgba(43,58,155,.92),rgba(28,38,96,.85))}',
    '.cel-label{font-size:14px;font-weight:600;text-transform:uppercase;letter-spacing:.15em;opacity:.9}',
    '.cel-num{font-size:min(32vw,8.5rem);font-weight:900;line-height:1;font-variant-numeric:tabular-nums;text-shadow:0 4px 24px rgba(0,0,0,.4);animation:cel-pulse 1s ease-out}',
    '@keyframes cel-pulse{0%{transform:scale(1.5);opacity:0}25%{transform:scale(1);opacity:1}85%{opacity:1}100%{transform:scale(.9);opacity:.4}}',
    '.cel-party{position:absolute;inset:0;animation:cel-party ' + PARTY_MS + 'ms linear both}',
    '@keyframes cel-party{0%{opacity:0}3%,93%{opacity:1}100%{opacity:0}}',
    '.cel-christmas .cel-party{background:radial-gradient(ellipse at center,rgba(8,46,34,.82) 0%,rgba(8,46,34,.62) 60%,rgba(8,46,34,.45) 100%)}',
    '.cel-new-year .cel-party{background:radial-gradient(ellipse at center,rgba(10,16,48,.84) 0%,rgba(10,16,48,.64) 60%,rgba(10,16,48,.48) 100%)}',
    '.cel-title{text-align:center;color:#fff;animation:cel-in 1.2s cubic-bezier(.2,1.4,.4,1) both}',
    '.cel-title b{display:block;font-size:clamp(3rem,10vw,4.5rem);font-weight:900;line-height:1.1}',
    '.cel-christmas .cel-title b{text-shadow:0 0 24px rgba(63,174,121,.9),0 4px 18px rgba(0,0,0,.5)}',
    '.cel-new-year .cel-title b{text-shadow:0 0 24px rgba(255,210,122,.85),0 4px 18px rgba(0,0,0,.5)}',
    '.cel-title span{display:block;margin-top:8px;font-size:clamp(1.1rem,3vw,1.5rem);font-weight:600;opacity:.9}',
    '@keyframes cel-in{0%{transform:scale(.3);opacity:0}100%{transform:scale(1);opacity:1}}',
    '.cel canvas{position:absolute;inset:0;width:100%;height:100%}',
    '@media (prefers-reduced-motion:reduce){.cel-num,.cel-title{animation:none}}'
  ].join('');

  var root = null, shownKey = '', dismissed = null, stopAnim = null, timer = 0;

  function el(tag, cls, text) {
    var e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  }

  function clear() {
    if (stopAnim) stopAnim();
    stopAnim = null;
    if (root) root.parentNode.removeChild(root);
    root = null;
    shownKey = '';
  }

  function mount(p) {
    clear();
    if (!doc.getElementById('cel-style')) {
      var st = el('style'); st.id = 'cel-style'; st.textContent = CSS; doc.head.appendChild(st);
    }
    root = el('div', 'cel cel-' + p.kind);
    root.setAttribute('data-celebration', p.kind + '-' + p.phase);
    var t = TEXT[p.kind];
    if (p.phase === 'countdown') {
      var c = el('div', 'cel-center'), disc = el('div', 'cel-disc');
      disc.appendChild(el('span', 'cel-label', t.label));
      disc.appendChild(el('span', 'cel-num', String(p.seconds)));
      c.appendChild(disc); root.appendChild(c);
    } else {
      var party = el('div', 'cel-party');
      party.style.animationDelay = (-p.elapsedMs) + 'ms';
      if (!still) {
        var canvas = el('canvas');
        canvas.setAttribute('aria-hidden', 'true');
        party.appendChild(canvas);
        stopAnim = animate(canvas, p.kind);
      }
      var center = el('div', 'cel-center'), title = el('div', 'cel-title');
      title.setAttribute('role', 'status');
      title.appendChild(el('b', '', t.title));
      title.appendChild(el('span', '', t.sub));
      center.appendChild(title); party.appendChild(center); root.appendChild(party);
    }
    var x = el('button', 'cel-x', '✕');
    x.type = 'button';
    x.setAttribute('aria-label', 'Fechar animação');
    x.addEventListener('click', function () { dismissed = p.target; clear(); });
    root.appendChild(x);
    doc.body.appendChild(root);
  }

  function tick() {
    w.clearTimeout(timer);
    var t = now(), p = phaseAt(t);
    if (p && dismissed !== p.target) {
      var key = p.target + p.phase + (p.phase === 'countdown' ? p.seconds : '');
      if (key !== shownKey) {
        if (p.phase === 'countdown' && root && root.getAttribute('data-celebration') === p.kind + '-countdown') {
          var num = root.querySelector('.cel-num'), fresh = el('span', 'cel-num', String(p.seconds));
          num.parentNode.replaceChild(fresh, num); // novo elemento: reinicia o "pulso"
        } else {
          mount(p);
        }
        shownKey = key;
      }
    } else if (root) {
      clear();
    }
    if (p) timer = w.setTimeout(tick, 200);
    else {
      var wait = msUntilNext(t);
      if (wait !== null) timer = w.setTimeout(tick, Math.min(wait, 60000));
    }
  }

  /* ---------- Animação: neve (Natal) ou fogos + confete (Ano Novo) ---------- */

  function animate(canvas, kind) {
    var ctx = canvas.getContext && canvas.getContext('2d');
    if (!ctx) return null;
    var dpr = Math.min(w.devicePixelRatio || 1, 2), W = 0, H = 0, frame = 0, TAU = Math.PI * 2;
    function resize() {
      W = w.innerWidth; H = w.innerHeight;
      canvas.width = W * dpr; canvas.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();
    w.addEventListener('resize', resize);

    var i, flakes = [], confetti = [], rockets = [], sparks = [], lastLaunch = 0;
    var COLORS = ['#ffd27a', '#ffffff', '#8fb8ff', '#ff8fa3', '#9be7c4', '#c9a2ff'];
    function pick(list) { return list[Math.floor(Math.random() * list.length)]; }
    if (kind === 'christmas') {
      for (i = 0; i < 140; i++) {
        var d = Math.random();
        flakes.push({ x: Math.random() * W, y: Math.random() * H, r: 1.5 + d * 3, v: 30 + d * 70, a: 0.5 + d * 0.5,
          // Caminho próprio: direção (a maioria para a direita, levada pelo vento) e duas ondas de ritmo e largura sorteados.
          w: (Math.random() * 1.4 - 0.4) * (18 + d * 40),
          s1: 12 + Math.random() * 28, f1: 0.4 + Math.random() * 0.7, p1: Math.random() * TAU,
          s2: 4 + Math.random() * 14, f2: 1.2 + Math.random() * 1.3, p2: Math.random() * TAU });
      }
    } else {
      for (i = 0; i < 60; i++) {
        confetti.push({ x: Math.random() * W, y: Math.random() * H, v: 60 + Math.random() * 90, rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 6, sway: 10 + Math.random() * 25, p: Math.random() * TAU, color: pick(COLORS) });
      }
    }

    var prev = 0;
    function loop(ms) {
      var t = ms / 1000, dt = prev ? Math.min(0.05, t - prev) : 0.016, k;
      prev = t;
      ctx.clearRect(0, 0, W, H);
      if (kind === 'christmas') {
        ctx.fillStyle = '#ffffff';
        for (k = 0; k < flakes.length; k++) {
          var f = flakes[k];
          f.y += f.v * dt;
          f.x += f.w * dt;
          // Troca de lado fora da tela: a margem (64) cobre a soma das ondas.
          if (f.x > W + 64) f.x = -64; else if (f.x < -64) f.x = W + 64;
          if (f.y > H + 6) { f.y = -6; f.x = Math.random() * W; }
          ctx.globalAlpha = f.a;
          ctx.beginPath(); ctx.arc(f.x + Math.sin(t * f.f1 + f.p1) * f.s1 + Math.sin(t * f.f2 + f.p2) * f.s2, f.y, f.r, 0, TAU); ctx.fill();
        }
      } else {
        if (ms - lastLaunch > 450) {
          lastLaunch = ms;
          rockets.push({ x: W * (0.1 + Math.random() * 0.8), y: H, vy: -(8 + Math.random() * 4), burstY: H * (0.12 + Math.random() * 0.35), color: pick(COLORS) });
        }
        ctx.lineCap = 'round';
        for (k = rockets.length - 1; k >= 0; k--) {
          var r = rockets[k];
          ctx.globalAlpha = 1; ctx.strokeStyle = r.color; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(r.x, r.y); r.y += r.vy; r.vy *= 0.985; ctx.lineTo(r.x, r.y + 10); ctx.stroke();
          if (r.y <= r.burstY || r.vy > -2) {
            var n = 50 + Math.floor(Math.random() * 30), s = 2.5 + Math.random() * 2.5;
            for (var j = 0; j < n; j++) {
              var a = TAU * j / n, sp = s * (0.6 + Math.random() * 0.4);
              sparks.push({ x: r.x, y: r.y, px: r.x, py: r.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1, color: Math.random() < 0.8 ? r.color : '#ffffff' });
            }
            rockets.splice(k, 1);
          }
        }
        for (k = sparks.length - 1; k >= 0; k--) {
          var q = sparks[k];
          q.px = q.x; q.py = q.y; q.vx *= 0.97; q.vy = q.vy * 0.97 + 0.06; q.x += q.vx; q.y += q.vy; q.life -= 0.012;
          if (q.life <= 0) { sparks.splice(k, 1); continue; }
          ctx.globalAlpha = q.life; ctx.strokeStyle = q.color; ctx.lineWidth = 2.2;
          ctx.beginPath(); ctx.moveTo(q.px, q.py); ctx.lineTo(q.x, q.y); ctx.stroke();
        }
        for (k = 0; k < confetti.length; k++) {
          var c = confetti[k];
          c.y += c.v * dt; c.rot += c.vr * dt;
          if (c.y > H + 10) { c.y = -10; c.x = Math.random() * W; }
          ctx.save();
          ctx.globalAlpha = 0.95; ctx.fillStyle = c.color;
          ctx.translate(c.x + Math.sin(t + c.p) * c.sway, c.y); ctx.rotate(c.rot);
          ctx.fillRect(-4, -7, 8, 14);
          ctx.restore();
        }
      }
      ctx.globalAlpha = 1;
      frame = w.requestAnimationFrame(loop);
    }
    frame = w.requestAnimationFrame(loop);
    return function () { w.cancelAnimationFrame(frame); w.removeEventListener('resize', resize); };
  }

  function start() {
    tick();
    doc.addEventListener('visibilitychange', function () { if (doc.visibilityState === 'visible') tick(); });
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start); else start();
})(window);
