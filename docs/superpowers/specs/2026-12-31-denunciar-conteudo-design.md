# Denunciar conteúdo no chat da visita e no Assistente

Aprovado em 31/12/2026.

**Objetivo:** permitir denunciar, dentro do app, uma mensagem do chat da visita ou uma resposta do
Assistente. A política do Google Play pede isso para conteúdo de usuários e conteúdo gerado por IA.

## Regras

- **Denunciar** aparece nas mensagens dos outros e nas respostas do Assistente. Não aparece nas próprias
  mensagens nem nos avisos de erro do Assistente.
- Motivo obrigatório: Ofensivo ou assédio, Sexual, Violência ou ameaça, Informação falsa ou perigosa,
  Outro. Comentário opcional, até 500 caracteres.
- A denúncia guarda quem denunciou, a visita, o motivo e uma cópia do texto. No chat, a cópia e o autor
  vêm do banco. A resposta do Assistente não é gravada no banco, então o texto vem do app.
- Cada pessoa denuncia o mesmo conteúdo uma vez.
- Aviso no sininho, sem WhatsApp, para os administradores da empresa de quem denunciou e para os super
  administradores ativos. O autor da mensagem nunca é avisado, mesmo que seja administrador.
- Só denuncia quem enxerga a visita (respeita o escopo por cliente, migration `20261026`,
  quando ele for aplicado; hoje todos enxergam).
- Exige internet: não entra na fila offline.

## Alternativas descartadas

- Só o aviso, sem tabela: não deixa histórico.
- E-mail: tira a pessoa do app, e a política pede a denúncia dentro dele.

## Fora do escopo

Tela para tratar denúncias (consulta pelo SQL Editor), ocultar mensagem e bloquear usuário.

## Plano

1. Migration `20261304`: tabela `content_reports`, `fn_content_report_chat` e `fn_content_report_ai`, com DOWN e TESTE.
2. `services/moderation/contentReportService.ts` e fachada: `reportChatMessage`, `reportAiAnswer`.
3. `components/moderation/ReportContentButton.tsx`: botão e janela.
4. Botão no chat e no Assistente; abrir a visita ao tocar no aviso (`App.tsx`).
