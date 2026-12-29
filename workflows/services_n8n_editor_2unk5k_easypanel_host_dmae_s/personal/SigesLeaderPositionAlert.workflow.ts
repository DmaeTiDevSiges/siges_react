import { workflow, node, links } from '@n8n-as-code/transformer';

// <workflow-map>
// Workflow : SigesLeaderPositionAlert
// Nodes   : 5  |  Connections: 5
//
// NODE INDEX
// ──────────────────────────────────────────────────────────────────
// Property name                    Node type (short)         Flags
// ScheduleTrigger                    scheduleTrigger
// RunAlerts                          postgres                   [creds]
// HasNumber                          filter
// OneByOne                           splitInBatches
// SendWhatsapp                       evolutionApi               [onError→regular] [creds] [retry]
//
// ROUTING MAP
// ──────────────────────────────────────────────────────────────────
// ScheduleTrigger
//    → RunAlerts
//      → HasNumber
//        → OneByOne
//          .out(1) → SendWhatsapp
//            → OneByOne (↩ loop)
// </workflow-map>

// WhatsApp ao líder em visita sem posição há mais de 15 min, no expediente dele.
// A regra fica no banco (migration 20261289); aqui só agenda e envia.
// Spec: docs/superpowers/specs/2026-12-27-aviso-lider-sem-posicao-whatsapp-design.md

@workflow({
    name: 'SigesLeaderPositionAlert',
    active: false,
    settings: {
        executionOrder: 'v1',
        timezone: 'America/Sao_Paulo',
        callerPolicy: 'workflowsFromSameOwner',
        availableInMCP: false,
    },
})
export class SigesLeaderPositionAlertWorkflow {
    @node({
        id: '8d2e5b71-3c4f-4a6b-8e19-5f7a9c0d2b01',
        name: 'Schedule Trigger',
        type: 'n8n-nodes-base.scheduleTrigger',
        version: 1.3,
        position: [0, 0],
    })
    ScheduleTrigger = {
        rule: {
            interval: [
                {
                    field: 'cronExpression',
                    expression: '*/5 * * * *',
                },
            ],
        },
    };

    // Teste com um líder: fn_leader_position_alerts_run(<id do usuário>).
    @node({
        id: '8d2e5b71-3c4f-4a6b-8e19-5f7a9c0d2b02',
        name: 'Run Alerts',
        type: 'n8n-nodes-base.postgres',
        version: 2.4, // a 2.7 não é reconhecida pelo n8n instalado
        position: [240, 0],
        credentials: { postgres: { id: 'saGmJEgCsB02w78r', name: 'SIGES Postgres' } },
    })
    RunAlerts = {
        operation: 'executeQuery',
        query: 'SELECT * FROM public.fn_leader_position_alerts_run();',
        options: {},
    };

    // Sem ninguém a avisar, o nó anterior pode devolver um item sem número.
    @node({
        id: '8d2e5b71-3c4f-4a6b-8e19-5f7a9c0d2b03',
        name: 'Has Number',
        type: 'n8n-nodes-base.filter',
        version: 2.2,
        position: [480, 0],
    })
    HasNumber = {
        conditions: {
            options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
            conditions: [
                {
                    id: '8d2e5b71-3c4f-4a6b-8e19-5f7a9c0d2b13',
                    leftValue: '={{ $json.number }}',
                    rightValue: '',
                    operator: { type: 'string', operation: 'notEmpty', singleValue: true },
                },
            ],
            combinator: 'and',
        },
        looseTypeValidation: true,
        options: {},
    };

    // Um líder por vez: a nova tentativa reexecuta o nó inteiro e, em lote,
    // a falha de um reenviaria a mensagem aos demais.
    @node({
        id: '8d2e5b71-3c4f-4a6b-8e19-5f7a9c0d2b05',
        name: 'One By One',
        type: 'n8n-nodes-base.splitInBatches',
        version: 3,
        position: [720, 0],
    })
    OneByOne = {
        batchSize: 1,
        options: {},
    };

    // Um número inválido não impede o envio aos demais: após as tentativas, segue.
    @node({
        id: '8d2e5b71-3c4f-4a6b-8e19-5f7a9c0d2b04',
        name: 'Send WhatsApp',
        type: 'n8n-nodes-evolution-api.evolutionApi',
        version: 1,
        position: [960, 0],
        credentials: { evolutionApi: { id: 'L9NGnOBfKW7Jkuq8', name: 'Evolution account' } },
        onError: 'continueRegularOutput',
        retryOnFail: true,
    })
    SendWhatsapp = {
        resource: 'messages-api',
        instanceName: 'SIGES',
        remoteJid: '={{ $json.number }}',
        messageText: '={{ $json.msg }}',
        options_message: {},
    };

    @links()
    defineRouting() {
        this.ScheduleTrigger.out(0).to(this.RunAlerts.in(0));
        this.RunAlerts.out(0).to(this.HasNumber.in(0));
        this.HasNumber.out(0).to(this.OneByOne.in(0));
        this.OneByOne.out(1).to(this.SendWhatsapp.in(0));
        this.SendWhatsapp.out(0).to(this.OneByOne.in(0));
    }
}
