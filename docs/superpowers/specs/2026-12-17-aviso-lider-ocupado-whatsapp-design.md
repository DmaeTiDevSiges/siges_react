# Aviso por WhatsApp ao líder com visita aberta além da jornada

> **Atualização de 27/12/2026:** o aviso passou a ser só por WhatsApp (migration 20261290). A função devolve número e texto, e o próprio fluxo `SigesLeaderBusyAlert` envia; nada é criado em `users_notifications`. Líder sem WhatsApp não é avisado. Onde o texto abaixo divergir, vale esta nota.

## Intenção
Avisar o líder por WhatsApp quando uma visita dele ficar aberta além da jornada: 10h para quem trabalha de segunda a sexta (08:00–18:00), 12h para quem faz 12x36. Motivo presumido: visitas esquecidas abertas mantêm o líder ocupado e distorcem as horas.

## Metas
- Um único aviso por visita, só para o líder dela (`ov_team_leader_id`).
- Não chegar de madrugada nem na folga quando a visita começou no expediente.
- Reaproveitar o envio que já existe.

## Fora do escopo
- Somar horas de várias visitas na mesma jornada.
- Avisar supervisor ou encerrar a visita automaticamente.
- Férias, atestados, feriados e trocas pontuais de escala.

## O que já existe
- `users.shift_start` / `shift_end`: expediente, com padrão 08:00–18:00.
- `orders_visits.ov_started_at`: início da visita, em horário de São Paulo.
- Inserir em `users_notifications` aciona o gatilho `n8n_whatsappUserNotification`, que chama o fluxo `SigesWhatsappUserNotification` e envia para `user_to_whatsapp`.

## Abordagens
| Abordagem | Troca |
|---|---|
| **A. n8n agenda, banco decide e cria a notificação (escolhida)** | Regra num só lugar, testável em SQL. Aviso também aparece no app. Exige migration. |
| B. n8n consulta, calcula e envia | Sem função no banco, mas a regra fica em código dentro do fluxo e é preciso controlar repetição à parte. |
| C. Agendar no próprio banco (`pg_cron`) | Dispensa o n8n na verificação, mas foge do pedido e depende de extensão não confirmada no servidor. |

**Quando o limite cai fora do expediente:** foi escolhido avisar no fim do expediente, em vez de esperar o próximo dia de trabalho.

## Regras

### Regime
A duração do expediente soma 24h quando o fim é menor que o início.

| Regime (informado no cadastro) | Dias de trabalho |
|---|---|
| Segunda a sexta | Segunda a sexta |
| 12x36 | Dia de referência e, a partir dele, dia sim, dia não |

O limite é a duração do expediente nos dois regimes (08–18 = 10h; 07–19 e 19–07 = 12h). O regime é explícito, por decisão de 17/12/2026: o horário sozinho não distingue quem alterna folga.

- A alternância vale para datas antes e depois da referência: trabalha quando a diferença em dias é par.
- Em turno que vira a noite, vale a data em que ele **começa**.
- Ficam **pendentes**, sem aviso: regime não definido, expediente vazio, início igual ao fim, ou 12x36 sem dia de referência.

### Horário do aviso
1. Limite = início da visita + duração do expediente, em horas corridas, sem descontar almoço.
2. Visita iniciada dentro de um expediente em dia de trabalho: avisa no fim daquele expediente. Como o limite é igual à duração do expediente, ele nunca vence antes do fim.
3. Visita iniciada na folga ou fora do horário: avisa no limite.

| Expediente | Início da visita | Aviso |
|---|---|---|
| 08–18 | Seg 08:00 | Seg 18:00 (fim do expediente, 10h de visita) |
| 08–18 | Seg 15:00 | Seg 18:00 (fim do expediente) |
| 08–18 | Sáb 09:00 | Sáb 19:00 (limite) |
| 07–19, trabalha qui | Qui 15:00 | Qui 19:00 (fim do expediente) |
| 19–07, trabalha qui | Sex 02:00 | Sex 07:00 (fim do turno iniciado na qui) |
| 07–19, folga sex | Sex 09:00 | Sex 21:00 (limite) |

O envio ocorre até 15 minutos depois desse horário.

### Visitas consideradas
`ov_status_id = 1`, não excluída, cancelada ou arquivada, com início preenchido, e líder ativo (`status_id = 2`). Cada visita gera no máximo um aviso, mesmo que seja reaberta ou troque de líder.

### Mensagens
- **Limite (visita iniciada na folga ou fora do horário):** "Olá, João! Você está na visita 1234 há mais de 10 horas. Se já terminou, encerre-a no SIGES. Se continua em atendimento, desconsidere."
- **Fim do expediente:** "Olá, João! Seu expediente terminou e a visita 1234 continua aberta. Se já terminou, encerre-a no SIGES. Se continua em atendimento, desconsidere."

## Partes

### Cadastro do usuário
- Novas colunas `users.work_regime` (`SEG_SEX` ou `12X36`) e `users.shift_reference_date` (`date`), opcionais no banco.
- Campo "Regime de trabalho", com "Segunda a sexta" e "12x36". Usuário novo começa em segunda a sexta.
- A migration preenche o regime dos líderes ativos: expediente de 12h vira 12x36; menor, segunda a sexta; maior fica em branco.
- Campo "Dia de referência da escala 12x36", com o texto "Informe um dia em que a pessoa trabalhou. No turno da noite, o dia em que ele começou."
- Aparece no cadastro de usuário e na aba Jornada do perfil. O dia de referência é exibido e obrigatório quando o regime é 12x36.
- Mesma permissão de edição do expediente: o próprio usuário ou administrador.
- Ao mudar para segunda a sexta, o dia de referência é apagado ao salvar.
- Corrigir a criação de usuário, que hoje grava sempre 08:00–18:00 e ignora o expediente digitado.

### Banco (migration manual, com arquivo de reversão)
- Tabela de controle com uma linha por visita avisada: visita (chave única), líder, motivo, horário previsto e horário de criação. Sem acesso para usuários do app.
- Função de cálculo, somente leitura, usada pela simulação e pelo envio.
- Função de envio, que recebe a data de ativação, ignora avisos previstos antes dela, e grava controle e notificação na mesma transação. Execuções simultâneas não duplicam o aviso.
- As funções não podem ser executadas por usuários do app.
- A notificação preenche `o_id`, `ov_id` e `user_to_whatsapp`. Sem WhatsApp cadastrado, o aviso fica só no app.

### n8n
Fluxo novo, `SigesLeaderBusyAlert`: agendamento em :00, :15, :30 e :45 (horário de São Paulo) → nó Postgres que executa a função de envio, com a credencial "SIGES Postgres" já usada em outro fluxo. Nasce desativado. A data de ativação fica no próprio fluxo.

## Implantação
1. Aplicar a migration e publicar o app.
2. Rodar a simulação, que não envia nada: lista líderes com expediente, regime e pendências, e visitas abertas com o horário previsto do aviso.
3. Corrigir expedientes e preencher os dias de referência. Atenção a quem faz 12x36 e ainda está com o padrão 08:00–18:00.
4. Testar o envio com um único líder.
5. Definir a data de ativação e ativar o fluxo.

Para interromper, basta desativar o fluxo.

## Limites conhecidos
- Visita encerrada sem internet pode gerar aviso até o celular sincronizar.
- Se o WhatsApp falhar após as tentativas do n8n, o aviso não é reenviado, mas continua no app.
- Se o n8n ficar parado, os avisos atrasados saem quando ele voltar, inclusive fora do horário.

## Testes
- SQL: todas as linhas da tabela de exemplos, virada de mês e de ano, data anterior à referência, pendências, segunda execução sem novo aviso e visita anterior à ativação.
- App: campo aparece, é exigido, é salvo e é apagado conforme o regime.

## A conferir antes de implementar
O banco de produção não estava acessível ao escrever este documento. Confirmar com o `supabase-ro`:
- colunas de `users`, `orders_visits` e `users_notifications`, e o gatilho de envio;
- expedientes cadastrados dos líderes ativos;
- se a credencial "SIGES Postgres" do n8n funciona e pode executar a função.
