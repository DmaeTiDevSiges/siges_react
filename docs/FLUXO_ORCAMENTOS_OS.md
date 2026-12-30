# Fluxo de orçamentos da OS

Do rascunho à decisão. Aprovado e cancelado são situações finais. O rejeitado aguarda correção: edita-se o orçamento final e reenvia-se para análise, ou cancela-se em definitivo.

```mermaid
flowchart TD
    subgraph INC["Inclusão"]
        A(["Abrir a OS, aba Orçamentos"]) --> B{"A OS tem empresa responsável?"}
        B -- Não --> B1["Inclusão bloqueada:<br/>definir a empresa na OS"]
        B -- Sim --> C["Novo orçamento:<br/>descrição, data, valores<br/>e documentos (opcionais)"]
        C -- Salvar --> D(["Rascunho"])
        D <-- Editar --> D1["Editar rascunho:<br/>dados, valores e documentos"]
        D -- Excluir --> D2["Orçamento excluído<br/>(só é possível em rascunho)"]
        D --> E{"Total maior que zero?"}
        E -- Não --> D1
        E -- Sim --> F["Enviar para análise:<br/>avisa os gestores do contrato"]
    end

    subgraph ANA["Análise"]
        G(["Em análise<br/>(dados iniciais travados)"])
        G <-- Opcional --> G1["Orçamento final proposto:<br/>incluir ou editar documento e valores,<br/>e notificar os gestores da alteração"]
    end

    subgraph DEC["Decisão"]
        H{"Aprovar ou rejeitar?"}
        H -- Aprovar --> I{"Qual orçamento é aprovado?"}
        I -- Inicial --> I1["Orçamento inicial:<br/>mesmos documentos; os valores<br/>finais são os iniciais"]
        I -- Novo --> I2["Novo orçamento:<br/>exige documento e valor final;<br/>justificativa obrigatória se os valores mudarem"]
        I1 --> J(["Aprovado"])
        I2 --> J
        H -- Rejeitar --> K["Informar o motivo<br/>(obrigatório)"]
        K --> L(["Rejeitado"])
        J --> M["Notificação no app:<br/>para quem criou e para os gestores"]
        L --> M
    end

    subgraph REJ["Depois da rejeição"]
        N["Editar o orçamento final:<br/>documento e valores"]
        O["Reenviar para Análise:<br/>avisa os gestores do contrato"]
        Q["Cancelar orçamento:<br/>observação opcional"]
        N --> O
        Q --> S(["Cancelado"])
    end

    F --> G
    G --> H
    L -- Corrigir --> N
    O --> G
    L -- Desistir --> Q
    S --> M

    classDef rascunho fill:#4b5468,stroke:#4b5468,color:#fff
    classDef analise fill:#1240e0,stroke:#1240e0,color:#fff
    classDef aprovado fill:#0f7a43,stroke:#0f7a43,color:#fff
    classDef rejeitado fill:#c0202b,stroke:#c0202b,color:#fff
    classDef cancelado fill:#6b7280,stroke:#6b7280,color:#fff
    class D rascunho
    class G analise
    class J aprovado
    class L rejeitado
    class S cancelado
```

Quem envia, propõe, decide ou cancela não recebe o próprio aviso.

## Permissão exigida em cada ação

| Ação | Rota | Permissão |
|---|---|---|
| Ver a aba | `orders_budgets` | ver |
| Incluir orçamento | `orders_budgets` | criar |
| Editar rascunho | `orders_budgets` | editar |
| Excluir rascunho | `orders_budgets` | excluir |
| Enviar para análise | `orders_budgets_send_to_approve` | ver |
| Propor o final e notificar | `orders_budgets_send_to_approve` | ver |
| Editar o final do rejeitado e reenviar | `orders_budgets_send_to_approve` | ver |
| Aprovar ou rejeitar | `orders_budgets_approve_disapprove` | ver |
| Cancelar o rejeitado | `orders_budgets_approve_disapprove` | ver |

## Regras que não aparecem no desenho

- Todas as ações exigem conexão com a internet.
- A empresa do orçamento é sempre a responsável pela OS, e não a de quem cadastra.
- A validade, quando informada, não pode ser anterior à data do orçamento.
- Os documentos podem ser PDF, JPG, PNG, Word ou Excel.
- Ao aprovar um novo orçamento, o documento já incluído durante a análise é aproveitado.
- O rejeitado só pode ser reenviado se o orçamento final foi salvo depois da rejeição.
- O motivo da rejeição continua no cartão na nova análise, como "Rejeição anterior", até a decisão seguinte.
- O cancelado não pode ser alterado, reenviado nem reaberto.
- No painel, o período vale para aprovados e cancelados; os rejeitados aparecem sempre.
- Quem criou ou enviou o orçamento também pode decidir, se tiver a permissão de aprovar.

## Fonte

Código do app e migrations `20261255` a `20261301` (`dev/supabase/migrations/*orders_budgets*`), em 30/12/2026. O banco em produção não foi consultado. Desenho original da funcionalidade: [spec de orçamentos da OS](superpowers/specs/2026-12-17-orcamentos-os-design.md). Rejeitado e cancelado: [spec do reenvio e do cancelamento](superpowers/specs/2026-12-30-orcamento-rejeitado-reenvio-design.md).
