# Logo com enfeite de fim de ano

**Para quê:** completar o clima de festas que o app e a landing já têm, sem mexer na marca.

**Desenho aprovado em 20/12/2026**
- Natal (até 25/12): gorro vermelho. Ano Novo (26/12 a 01/01): chapéu de festa, com confete só quando o logo é grande.
- Datas: as de `utils/season.ts` e `public/seasonal.js`. Em 02/01/2027 o logo normal volta sozinho.
- Com enfeite: abertura, login, recuperação e redefinição de senha, menu lateral, botão de notificações, topo da landing.
- Sem enfeite: "carregando" (o logo gira), PDFs, e-mails e ícone instalado (exigiria publicar duas versões).

**Abordagens**
1. Enfeite em SVG sobreposto ao logo original (escolhida): não altera a marca e serve ao app e à landing.
2. Logo redesenhado por tema: mais marcante, mas mexe na marca e perde detalhe no tamanho pequeno.

**Como:** `public/season/logo-<tema>.svg` ocupa a mesma área do `siges_logo.png` (500x500). No app, `components/ui/SigesLogo.tsx` sobrepõe os dois; na landing, `public/seasonal.css`.

## Ícones instalados (Android e desktop)

Não trocam pela data: cada troca é uma versão nova. Conjuntos em `resources/icons/<normal|christmas|new-year>/`, gerados por `node scripts/season-icons.mjs generate` e postos no projeto com `node scripts/season-icons.mjs apply <tema>` (ícones Android em `res/mipmap-*` e `resources/desktop-icon.png`, usado pelo electron-builder).

Calendário: versão com `christmas` já; `new-year` a partir de 26/12 (opcional); `normal` a partir de 02/01/2027.
