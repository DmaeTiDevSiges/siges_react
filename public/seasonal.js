// Temas de fim de ano da landing (public/about.html), trocados sozinhos pela data, no horário de São Paulo:
// - christmas: até 25/12/2026 23:59:59;
// - new-year:  de 26/12/2026 00:00:00 a 01/01/2027 23:59:59;
// - depois disso, a página original.
// O ano dos exemplos de numeração ([data-year]) é sempre o ano corrente.
// Roda no <head>: marca <html data-season> antes da primeira pintura. Cores e formas em /seasonal.css.
// Para conferir outra data sem mexer no relógio: /?data=2026-12-31T23:59:50 (o tempo corre a partir dela).
(function (w) {
  var CHRISTMAS_START = Date.parse('2026-12-20T00:00:00-03:00');
  var NEW_YEAR_START = Date.parse('2026-12-26T00:00:00-03:00');
  var SEASON_END = Date.parse('2027-01-02T00:00:00-03:00');
  var THEME_COLOR = { christmas: '#0b2e24', 'new-year': '#0a1030' };

  function seasonAt(ms) {
    if (ms >= CHRISTMAS_START && ms < NEW_YEAR_START) return 'christmas';
    if (ms >= NEW_YEAR_START && ms < SEASON_END) return 'new-year';
    return null;
  }
  // São Paulo é UTC-3 fixo (sem horário de verão).
  function yearAt(ms) { return new Date(ms - 3 * 3600 * 1000).getUTCFullYear(); }
  function noteAt(ms) {
    var season = seasonAt(ms);
    if (season === 'christmas') return 'Feliz Natal e boas festas!';
    if (season === 'new-year') return yearAt(ms) === 2027 ? 'Feliz 2027!' : 'Que venha 2027!';
    return '';
  }

  w.SigesSeason = { seasonAt: seasonAt, yearAt: yearAt, noteAt: noteAt };
  var doc = w.document;
  if (!doc) return;

  var offset = 0;
  var simulated = /[?&]data=(\d{4}-\d\d-\d\d)(?:T(\d\d:\d\d(?::\d\d)?))?(?:&|$)/.exec(decodeURIComponent(w.location.search.replace(/%(?![0-9a-f]{2})/gi, '')));
  if (simulated) {
    var time = simulated[2] || '12:00:00';
    var start = Date.parse(simulated[1] + 'T' + (time.length === 5 ? time + ':00' : time) + '-03:00');
    if (!isNaN(start)) offset = start - Date.now();
  }
  function now() { return Date.now() + offset; }
  // Usado também por /celebration.js (contagem e festa da virada), para respeitar o ?data=.
  w.SigesSeason.now = now;

  var root = doc.documentElement;
  var meta = doc.querySelector('meta[name="theme-color"]');
  var originalColor = meta && meta.content;
  var ready = false, shownSeason, shownYear;

  function applySeason() {
    var season = seasonAt(now());
    if (season === shownSeason) return;
    shownSeason = season;
    if (season) root.setAttribute('data-season', season); else root.removeAttribute('data-season');
    if (meta) meta.content = THEME_COLOR[season] || originalColor;
    if (ready) startSky(season);
  }

  function applyText() {
    var t = now(), year = String(yearAt(t)), i;
    var note = doc.getElementById('season-note');
    var text = noteAt(t);
    if (note && note.textContent !== text) { note.textContent = text; note.hidden = !text; }
    if (year === shownYear) return;
    var els = doc.querySelectorAll('[data-year]');
    for (i = 0; i < els.length; i++) els[i].textContent = year;
    var ticket = doc.querySelector('.ticket');
    if (ticket) ticket.setAttribute('aria-label', ticket.getAttribute('aria-label').replace(/de \d{4}/, 'de ' + year));
    // Virada com a página aberta: o ano do topo entra de novo, animado.
    if (shownYear && ticket) ticket.classList.add('year-turned');
    shownYear = year;
  }

  /* ---------- Céu do topo: neve e pisca-pisca no Natal, fogos no Ano Novo ---------- */

  var TAU = Math.PI * 2;
  var frame = 0, observer = null, onResize = null;

  function stopSky() {
    w.cancelAnimationFrame(frame);
    if (observer) observer.disconnect();
    if (onResize) w.removeEventListener('resize', onResize);
    observer = onResize = null;
  }

  function startSky(season) {
    stopSky();
    var canvas = doc.getElementById('season-sky');
    var ctx = canvas && canvas.getContext && canvas.getContext('2d');
    if (!ctx) return;
    canvas.hidden = !season;
    if (!season) return;

    var still = w.matchMedia && w.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var width = 0, height = 0, scene, running = false;

    function resize() {
      var box = canvas.getBoundingClientRect();
      if (scene && box.width === width && box.height === height) return;
      var dpr = Math.min(w.devicePixelRatio || 1, 2);
      width = box.width; height = box.height;
      canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      scene = season === 'christmas' ? snowScene(ctx, width, height) : fireworksScene(ctx, width, height);
      if (still || !running) draw(still ? 2.1 : w.performance.now() / 1000);
    }
    function draw(t) { ctx.clearRect(0, 0, width, height); scene(t); }
    function loop(ms) { draw(ms / 1000); frame = w.requestAnimationFrame(loop); }

    resize();
    onResize = resize;
    w.addEventListener('resize', onResize);
    if (still) return;
    function play(on) {
      if (on === running) return;
      running = on;
      w.cancelAnimationFrame(frame);
      if (on) frame = w.requestAnimationFrame(loop);
    }
    if (!w.IntersectionObserver) return play(true);
    // Só anima com o topo à vista.
    observer = new w.IntersectionObserver(function (entries) { play(entries[entries.length - 1].isIntersecting); });
    observer.observe(canvas);
  }

  function snowScene(ctx, width, height) {
    var i, flakes = [], bulbs = [], colors = ['#ff5a52', '#ffd166', '#5fd39a', '#7cc4ff'];
    var count = Math.min(150, Math.round(width * height / 6500));
    for (i = 0; i < count; i++) {
      var depth = Math.random();
      flakes.push({ x: Math.random() * (width + 120), y: Math.random() * height, r: 0.8 + depth * 2.2, v: 14 + depth * 34, a: 0.3 + depth * 0.5,
        // Caminho próprio: direção (a maioria para a direita, levada pelo vento) e duas ondas de ritmo e largura sorteados.
        w: (Math.random() * 1.4 - 0.4) * (10 + depth * 22),
        s1: 10 + Math.random() * 26, f1: 0.3 + Math.random() * 0.6, p1: Math.random() * TAU,
        s2: 4 + Math.random() * 14, f2: 1 + Math.random() * 1.2, p2: Math.random() * TAU });
    }
    var spans = Math.max(2, Math.round(width / 230)), span = width / spans, sag = 20;
    function wireY(x) { var u = (x % span) / span; return 4 + sag * 4 * u * (1 - u); }
    for (i = 0; i < spans * 6; i++) bulbs.push({ x: (i + 0.5) * span / 6, color: colors[i % 4], p: Math.random() * TAU });

    return function (t) {
      var k, f, b;
      // Sai e volta pelas laterais fora da tela: a margem (60) cobre a soma das ondas.
      var lane = width + 120;
      ctx.fillStyle = '#ffffff';
      for (k = 0; k < flakes.length; k++) {
        f = flakes[k];
        ctx.globalAlpha = f.a;
        ctx.beginPath();
        var x = ((f.x + t * f.w) % lane + lane) % lane - 60 + Math.sin(t * f.f1 + f.p1) * f.s1 + Math.sin(t * f.f2 + f.p2) * f.s2;
        ctx.arc(x, (f.y + t * f.v) % (height + 8) - 4, f.r, 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.strokeStyle = 'rgba(6, 20, 15, .9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (k = 0; k <= width; k += 4) ctx.lineTo(k, wireY(k));
      ctx.stroke();
      for (k = 0; k < bulbs.length; k++) {
        b = bulbs[k];
        var y = wireY(b.x) + 9, glow = 0.55 + 0.45 * Math.sin(t * 1.6 + b.p);
        ctx.fillStyle = b.color;
        ctx.globalAlpha = 0.22 * glow;
        ctx.beginPath(); ctx.arc(b.x, y, 13, 0, TAU); ctx.fill();
        ctx.globalAlpha = 0.5 + 0.5 * glow;
        ctx.beginPath(); ctx.ellipse(b.x, y, 4, 6, 0, 0, TAU); ctx.fill();
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#06140f';
        ctx.fillRect(b.x - 2.5, y - 9, 5, 4);
      }
    };
  }

  function fireworksScene(ctx, width, height) {
    var palettes = ['#ffd27a', '#ffffff', '#8fb8ff', '#ffb35c'];
    var stars = [], shells = [], i;
    for (i = 0; i < Math.round(width / 14); i++) stars.push({ x: Math.random() * width, y: Math.random() * height * 0.8, p: Math.random() * TAU });
    var slots = width < 700 ? 3 : 6, life = 2.6;
    for (i = 0; i < slots; i++) shells.push({ delay: i * 0.75, cycle: null });

    function launch(s, cycle) {
      s.cycle = cycle;
      s.x = width * (0.06 + Math.random() * 0.88);
      s.y = height * (0.1 + Math.random() * 0.34);
      s.size = Math.min(width, 900) * (0.1 + Math.random() * 0.09);
      s.color = palettes[Math.floor(Math.random() * palettes.length)];
      s.rays = [];
      var n = 40 + Math.floor(Math.random() * 24);
      for (var r = 0; r < n; r++) s.rays.push({ a: r / n * TAU, d: r % 2 ? 1 : 0.62 + Math.random() * 0.12 });
    }

    return function (t) {
      var k, s, q, r;
      ctx.fillStyle = '#ffffff';
      for (k = 0; k < stars.length; k++) {
        ctx.globalAlpha = 0.25 + 0.2 * Math.sin(t + stars[k].p);
        ctx.fillRect(stars[k].x, stars[k].y, 1.5, 1.5);
      }
      ctx.lineCap = 'round';
      var period = slots * 0.75 + 0.6;
      for (k = 0; k < shells.length; k++) {
        s = shells[k];
        var local = t - s.delay, cycle = Math.floor(local / period);
        if (cycle !== s.cycle) launch(s, cycle);
        var age = local - cycle * period;
        if (age > life) continue;
        ctx.strokeStyle = s.color;
        if (age < 0.6) { // subida
          q = age / 0.6;
          var top = height - (height - s.y) * (1 - (1 - q) * (1 - q));
          ctx.globalAlpha = 0.6 * q; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(s.x, top + 18); ctx.lineTo(s.x, top); ctx.stroke();
          continue;
        }
        q = (age - 0.6) / (life - 0.6);
        var out = 1 - Math.pow(1 - q, 3), tail = 1 - Math.pow(1 - Math.max(0, q - 0.09), 3), fall = q * q * s.size * 0.45;
        ctx.globalAlpha = 0.85 * (1 - q) * (1 - q * 0.4); ctx.lineWidth = 2.2 * (1 - q) + 0.4;
        ctx.beginPath();
        for (r = 0; r < s.rays.length; r++) {
          var ray = s.rays[r], cx = Math.cos(ray.a) * s.size * ray.d, cy = Math.sin(ray.a) * s.size * ray.d;
          ctx.moveTo(s.x + cx * tail, s.y + cy * tail + fall * 0.85);
          ctx.lineTo(s.x + cx * out, s.y + cy * out + fall);
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    };
  }

  function tick() { applySeason(); applyText(); }
  applySeason();
  doc.addEventListener('DOMContentLoaded', function () {
    ready = true;
    applyText();
    // Página aberta na virada troca sozinha, sem recarregar. Antes do céu: a troca não depende da animação.
    w.setInterval(tick, 1000);
    if (shownSeason) startSky(shownSeason);
  });
})(window);
