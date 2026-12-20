// A landing é a página inicial do site (siges-app.com.br/, servida pelo nginx) e o app fica em /app.
// Roda no <head> da landing, antes de ela aparecer, e leva para o app:
// - quem já tem sessão (o app abre logado);
// - links do próprio sistema que chegam na raiz: recuperação de senha (?code=, #access_token=..., ?auth=forgot)
//   e telas abertas por parâmetro (?screen=).
// O link do e-mail de nova senha (?token_hash=…&type=recovery) fica: a landing abre o modal "Nova senha".
// Âncoras da página (#modulos) e parâmetros de campanha (?utm_...) continuam na landing.
// #entrar (app sem sessão válida, utils/landingLogin.ts) também fica, mesmo com sessão guardada: evita ida e volta sem fim.
// Só age na raiz: em /about.html (ambiente local) a landing abre sempre.
(function (w) {
  try {
    var loc = w.location;
    if (loc.pathname !== '/' || loc.hash === '#entrar') return;
    var app = function () { loc.replace('/app' + loc.search + loc.hash); };
    if (/[#&](access_token|type|error|error_description)=/.test(loc.hash)) return app();
    if (/[?&]token_hash=[^&]/.test(loc.search) && /[?&]type=recovery(&|$)/.test(loc.search)) return;
    if (/[?&](code|token_hash|type|auth|screen|error)=/.test(loc.search)) return app();
    var ls = w.localStorage;
    for (var i = 0; i < ls.length; i++) {
      var key = ls.key(i);
      if (!/^sb-.+-auth-token$/.test(key)) continue;
      try {
        var s = JSON.parse(ls.getItem(key) || 'null');
        if (s && (s.refresh_token || (s.currentSession && s.currentSession.refresh_token))) return app();
      } catch (e) { /* valor inválido: segue procurando */ }
    }
  } catch (e) { /* sem localStorage ou erro qualquer: fica na landing */ }
})(window);
