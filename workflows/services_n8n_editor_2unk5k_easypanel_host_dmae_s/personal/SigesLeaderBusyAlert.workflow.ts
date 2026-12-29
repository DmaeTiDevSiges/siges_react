import { workflow, node, links } from '@n8n-as-code/transformer';

// <workflow-map>
// Workflow : SigesLeaderBusyAlert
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

// WhatsApp ao líder com visita aberta além da jornada.
// A regra fica no banco (migrations 20261254 e 20261290); aqui só agenda e envia.
// Spec: docs/superpowers/specs/2026-12-17-aviso-lider-ocupado-whatsapp-design.md

@workflow({
    name: 'SigesLeaderBusyAlert',
    active: false,
    settings: {
        executionOrder: 'v1',
        timezone: 'America/Sao_Paulo',
        callerPolicy: 'workflowsFromSameOwner',
        availableInMCP: false,
    },
})
export class SigesLeaderBusyAlertWorkflow {
    @node({
        id: '6f0c1a52-7b1e-4c5d-9a3e-2d8f4b7c1e01',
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
                    expression: '*/15 * * * *',
                },
            ],
        },
    };

    // 'infinity' = não avisa ninguém. Na ativação, trocar pela data e hora de
    // São Paulo ('AAAA-MM-DD HH:MM'): avisos previstos antes dela são ignorados.
    @node({
        id: '6f0c1a52-7b1e-4c5d-9a3e-2d8f4b7c1e02',
        name: 'Run Alerts',
        type: 'n8n-nodes-base.postgres',
        version: 2.4, // a 2.7 não é reconhecida pelo n8n instalado
        position: [240, 0],
        credentials: { postgres: { id: 'saGmJEgCsB02w78r', name: 'SIGES Postgres' } },
    })
    RunAlerts = {
        operation: 'executeQuery',
        query: `SELECT * FROM public.fn_leader_busy_alerts_run('infinity'::timestamp);`,
        options: {},
    };

    // Sem ninguém a avisar, o nó anterior pode devolver um item sem número.
    @node({
        id: '6f0c1a52-7b1e-4c5d-9a3e-2d8f4b7c1e03',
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
                    id: '6f0c1a52-7b1e-4c5d-9a3e-2d8f4b7c1e13',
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
        id: '6f0c1a52-7b1e-4c5d-9a3e-2d8f4b7c1e05',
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
        id: '6f0c1a52-7b1e-4c5d-9a3e-2d8f4b7c1e04',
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
