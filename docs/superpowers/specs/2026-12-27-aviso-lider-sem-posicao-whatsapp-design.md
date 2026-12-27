# Aviso por WhatsApp ao líder em visita sem posição há mais de 15 minutos

## Intenção
Quando um líder em visita fica mais de 15 minutos sem posição nova, enviar um WhatsApp para que ele abra o SIGES. Motivo presumido: manter o mapa confiável.

## Decidido pelo usuário
- Só WhatsApp: nada na lista de notificações do app.
- Um aviso por interrupção.
- A mensagem não menciona a localização.
- O horário de envio segue o regime de serviço de cada líder.

## Mensagem
> Olá, João! A visita 1234 continua em andamento. Abra o SIGES para manter o registro do atendimento atualizado. Se já terminou, encerre a visita.

## Regras
- Líder ativo (`is_team_leader`, `status_id = 2`), com WhatsApp cadastrado e visita aberta (`ov_status_id = 1`, com início, não excluída, cancelada ou arquivada).
- Referência = o mais recente entre `users_tracker.tracker_heartbeat_at` e o início da visita. Avisa quando passa de 15 minutos.
- A interrupção termina quando chega posição nova ou começa outra visita. Só então pode haver outro aviso.
- Envio só durante o expediente do líder, conforme o regime do cadastro (`work_regime`, `shift_start`, `shift_end`, `shift_reference_date`):
  - `SEG_SEX`: segunda a sexta, no horário do expediente.
  - `12X36`: dia sim, dia não a partir do dia de referência. Turno que vira a noite vale até o fim, na manhã seguinte.
- Na folga ou fora do horário não envia. Se a interrupção continuar ativa no início do próximo expediente, avisa nessa hora.
- Cadastro pendente (sem regime, sem expediente, início igual ao fim, ou 12x36 sem dia de referência): não envia e aparece como pendente na simulação.
- Reaproveita `fn_leader_shift_due` (migration 20261254), chamada com a hora atual: `FIM_EXPEDIENTE` significa que o líder está em expediente. Feriados, férias e trocas de escala não são considerados.
- Verificação a cada 5 minutos: durante o expediente, o aviso sai entre 15 e 20 minutos após a última posição.

## Abordagens
| Abordagem | Troca |
|---|---|
| **A. Banco decide, n8n envia direto (escolhida)** | Regra testável em SQL e nada aparece no app. Exige migration e fluxo novo. |
| B. Inserir em `users_notifications` | Reaproveita o envio atual, mas o aviso também aparece no app. |
| C. Regra dentro do n8n | Sem função no banco, mas difícil de testar e de controlar a repetição. |

## Partes
- **Banco (migration manual, com reversão e teste):** tabela de controle por líder e referência da interrupção; função de simulação, somente leitura; função de envio, que registra o aviso e devolve número e texto. Sem acesso para usuários do app. Execuções simultâneas não duplicam.
- **n8n:** fluxo novo, desativado: agenda → Postgres → Evolution (instância SIGES), com nova tentativa em falha.
- **App:** sem mudanças.

## Implantação
Aplicar a migration, rodar a simulação, testar com um líder e ativar o fluxo.

## Limites conhecidos
- Quem usa o SIGES pelo navegador só envia posição com a página aberta e receberá mais avisos.
- Sem internet, a mensagem chega quando o sinal voltar.
- Se o WhatsApp falhar após as tentativas, o aviso daquela interrupção se perde.

## A conferir antes de implementar
Com o `supabase-ro`: se a migration 20261254 está aplicada; líderes com regime ou expediente pendente; `cfg_app.tracker_config` atual (parado deve enviar bem abaixo de 15 min) e quantos líderes receberiam aviso hoje.
