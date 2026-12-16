# Duplicar avisos

## Intenção
Criar um aviso a partir de outro sem redigitar tudo. Motivo presumido: avisos que se repetem (alertas meteorológicos, desligamentos programados).

## Abordagens
| Abordagem | Troca |
|---|---|
| **A. Abrir o formulário preenchido (escolhida)** | Permite revisar antes de publicar; um clique a mais. |
| B. Gravar a cópia direto | Mais rápido, mas o aviso vai ao ar sem revisão. |

## Comportamento
- Botão "Duplicar" entre Editar e Excluir, visível com `canCreate('app_notices')`.
- Abre "Duplicar Aviso"; nada é gravado antes de "Criar Aviso".
- Copia título, mensagem, categoria, severidade, sistemas e painéis (`dashboards`).
- Vigência e visualização: de agora até 24 h depois, como em aviso novo.
- Não copia MO Extra, visualizações nem autoria. A cópia nasce ativa.
- A lista, antes limitada aos 20 primeiros avisos, ganha "Carregar mais" (`LoadMore`), de 20 em 20. Salvar, ativar ou excluir mantém a quantidade já carregada.

## Limites
Sem mudança no banco.
