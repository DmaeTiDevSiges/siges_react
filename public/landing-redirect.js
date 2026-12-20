// Página inicial do site: quem abre siges-app.com.br/ sem sessão vê a landing (/about.html).
// Roda antes do app (script síncrono no <head> do index.html; arquivo próprio porque a CSP
// só aceita scripts embutidos com hash). Fica de fora:
// - app Android/iOS (Capacitor) e desktop (Electron, file://), que mostram o login do app;
// - endereços com parâmetros ou hash (link de recuperação de senha, links diretos de telas);
// - ambiente local (localhost).
(function (w) {
  try {
    var loc = w.location;
    if (loc.protocol !== 'https:' && loc.protocol !== 'http:') return;
    if (loc.hostname === 'localhost' || loc.hostname === '127.0.0.1') return;
    if (w.Capacitor && typeof w.Capacitor.isNativePlatform === 'function' && w.Capacitor.isNativePlatform()) return;
    if (loc.pathname !== '/' && loc.pathname !== '/index.html') return;
    if (loc.search || loc.hash) return;
    var ls = w.localStorage;
    for (var i = 0; i < ls.length; i++) {
      var key = ls.key(i);
      if (!/^sb-.+-auth-token$/.test(key)) continue;
      try {
        var s = JSON.parse(ls.getItem(key) || 'null');
        if (s && (s.refresh_token || (s.currentSession && s.currentSession.refresh_token))) return;
      } catch (e) { /* valor inválido: segue procurando */ }
    }
    loc.replace('/about.html');
  } catch (e) { /* sem localStorage ou erro qualquer: abre o app normalmente */ }
})(window);
