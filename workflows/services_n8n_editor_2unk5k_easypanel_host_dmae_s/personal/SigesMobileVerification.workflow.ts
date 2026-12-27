import { workflow, node, links } from '@n8n-as-code/transformer';

// <workflow-map>
// Workflow : SigesMobileVerification
// Nodes   : 8  |  Connections: 8
//
// ROUTING MAP
// ──────────────────────────────────────────────────────────────────
// Webhook
//    → Claim
//      → HasRequest
//        → CheckNumber
//          → Exists
//            .out(0) → SendCode → Result
//            .out(1) → Result
//              → Finish
// </workflow-map>

// Envia por WhatsApp o código que verifica o celular do usuário.
// Entrada: { "request_id": "<uuid>" }. Resposta: { "status": "SENT" | "NO_WHATSAPP" | "FAILED" }.
// O código nasce no banco (migration 20261291) e só existe na mensagem: por isso as
// execuções NÃO são guardadas. Não ligar o salvamento para depurar.
// Spec: docs/superpowers/specs/2026-12-27-revisao-periodica-usuarios-design.md

@workflow({
    name: 'SigesMobileVerification',
    active: false,
    settings: {
        executionOrder: 'v1',
        timezone: 'America/Sao_Paulo',
        callerPolicy: 'workflowsFromSameOwner',
        availableInMCP: false,
        saveDataSuccessExecution: 'none',
        saveDataErrorExecution: 'none',
        saveManualExecutions: false,
    },
})
export class SigesMobileVerificationWorkflow {
    @node({
        id: '3b7f1c90-5a2d-4e8b-9c41-7d6e0f2a8b01',
        webhookId: '3b7f1c90-5a2d-4e8b-9c41-7d6e0f2a8bff',
        name: 'Webhook',
        type: 'n8n-nodes-base.webhook',
        version: 2,
        position: [0, 0],
    })
    Webhook = {
        httpMethod: 'POST',
        path: 'siges-mobile-verification',
        responseMode: 'lastNode',
        options: {},
    };

    // Só devolve linha na primeira vez, até 2 minutos depois do pedido.
    @node({
        id: '3b7f1c90-5a2d-4e8b-9c41-7d6e0f2a8b02',
        name: 'Claim',
        type: 'n8n-nodes-base.postgres',
        version: 2.4,
        position: [220, 0],
        credentials: { postgres: { id: 'saGmJEgCsB02w78r', name: 'SIGES Postgres' } },
    })
    Claim = {
        operation: 'executeQuery',
        query: 'SELECT * FROM public.fn_mobile_verification_claim($1::uuid);',
        options: { queryReplacement: '={{ $json.body.request_id }}' },
    };

    @node({
        id: '3b7f1c90-5a2d-4e8b-9c41-7d6e0f2a8b03',
        name: 'Has Request',
        type: 'n8n-nodes-base.filter',
        version: 2.2,
        position: [440, 0],
    })
    HasRequest = {
        conditions: {
            options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
            conditions: [
                {
                    id: '3b7f1c90-5a2d-4e8b-9c41-7d6e0f2a8b13',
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

    @node({
        id: '3b7f1c90-5a2d-4e8b-9c41-7d6e0f2a8b04',
        name: 'Check Number',
        type: 'n8n-nodes-evolution-api.evolutionApi',
        version: 1,
        position: [660, 0],
        credentials: { evolutionApi: { id: 'L9NGnOBfKW7Jkuq8', name: 'Evolution account' } },
        onError: 'continueRegularOutput',
    })
    CheckNumber = {
        resource: 'chat-api',
        operation: 'check-number',
        instanceName: 'SIGES',
        numbers: '={{ $json.number }}',
    };

    @node({
        id: '3b7f1c90-5a2d-4e8b-9c41-7d6e0f2a8b05',
        name: 'Exists',
        type: 'n8n-nodes-base.if',
        version: 2.2,
        position: [880, 0],
    })
    Exists = {
        conditions: {
            options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
            conditions: [
                {
                    id: '3b7f1c90-5a2d-4e8b-9c41-7d6e0f2a8b15',
                    leftValue: '={{ $json.data?.[0]?.exists === true }}',
                    rightValue: true,
                    operator: { type: 'boolean', operation: 'true', singleValue: true },
                },
            ],
            combinator: 'and',
        },
        looseTypeValidation: true,
        options: {},
    };

    // Sem nova tentativa automática: poderia mandar o código duas vezes.
    @node({
        id: '3b7f1c90-5a2d-4e8b-9c41-7d6e0f2a8b06',
        name: 'Send Code',
        type: 'n8n-nodes-evolution-api.evolutionApi',
        version: 1,
        position: [1100, -100],
        credentials: { evolutionApi: { id: 'L9NGnOBfKW7Jkuq8', name: 'Evolution account' } },
        onError: 'continueRegularOutput',
    })
    SendCode = {
        resource: 'messages-api',
        instanceName: 'SIGES',
        remoteJid: '={{ $json.data[0].jid }}',
        messageText: "={{ $('Has Request').first().json.msg }}",
        options_message: {},
    };

    @node({
        id: '3b7f1c90-5a2d-4e8b-9c41-7d6e0f2a8b07',
        name: 'Result',
        type: 'n8n-nodes-base.set',
        version: 3.4,
        position: [1320, 0],
    })
    Result = {
        assignments: {
            assignments: [
                {
                    id: '3b7f1c90-5a2d-4e8b-9c41-7d6e0f2a8b17',
                    name: 'request_id',
                    value: "={{ $('Has Request').first().json.request_id }}",
                    type: 'string',
                },
                {
                    id: '3b7f1c90-5a2d-4e8b-9c41-7d6e0f2a8b18',
                    name: 'status',
                    value: "={{ $('Send Code').isExecuted ? ($json.error || $json.success === false ? 'FAILED' : 'SENT') : ($('Check Number').first().json.data?.[0]?.exists === false ? 'NO_WHATSAPP' : 'FAILED') }}",
                    type: 'string',
                },
                {
                    id: '3b7f1c90-5a2d-4e8b-9c41-7d6e0f2a8b19',
                    name: 'jid',
                    value: "={{ $('Check Number').first().json.data?.[0]?.jid || '-' }}",
                    type: 'string',
                },
            ],
        },
        options: {},
    };

    @node({
        id: '3b7f1c90-5a2d-4e8b-9c41-7d6e0f2a8b08',
        name: 'Finish',
        type: 'n8n-nodes-base.postgres',
        version: 2.4,
        position: [1540, 0],
        credentials: { postgres: { id: 'saGmJEgCsB02w78r', name: 'SIGES Postgres' } },
    })
    Finish = {
        operation: 'executeQuery',
        query: "SELECT * FROM public.fn_mobile_verification_finish($1::uuid, $2, NULLIF($3, '-'));",
        options: { queryReplacement: '={{ $json.request_id }},{{ $json.status }},{{ $json.jid }}' },
    };

    @links()
    defineRouting() {
        this.Webhook.out(0).to(this.Claim.in(0));
        this.Claim.out(0).to(this.HasRequest.in(0));
        this.HasRequest.out(0).to(this.CheckNumber.in(0));
        this.CheckNumber.out(0).to(this.Exists.in(0));
        this.Exists.out(0).to(this.SendCode.in(0));
        this.Exists.out(1).to(this.Result.in(0));
        this.SendCode.out(0).to(this.Result.in(0));
        this.Result.out(0).to(this.Finish.in(0));
    }
}
