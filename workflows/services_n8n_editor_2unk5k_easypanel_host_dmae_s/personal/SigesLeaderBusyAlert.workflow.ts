import { workflow, node, links } from '@n8n-as-code/transformer';

// <workflow-map>
// Workflow : SigesLeaderBusyAlert
// Nodes   : 2  |  Connections: 1
//
// NODE INDEX
// ──────────────────────────────────────────────────────────────────
// Property name                    Node type (short)         Flags
// ScheduleTrigger                    scheduleTrigger
// RunAlerts                          postgres                   [creds]
//
// ROUTING MAP
// ──────────────────────────────────────────────────────────────────
// ScheduleTrigger
//    → RunAlerts
// </workflow-map>

// Avisa o líder com visita aberta além da jornada. A regra fica no banco
// (migration 20261254); o WhatsApp sai pelo SigesWhatsappUserNotification.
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
                    expression: '0,15,30,45 * * * *',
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
        version: 2.7,
        position: [240, 0],
        credentials: { postgres: { id: 'saGmJEgCsB02w78r', name: 'SIGES Postgres' } },
    })
    RunAlerts = {
        operation: 'executeQuery',
        query: `SELECT * FROM public.fn_leader_busy_alerts_run('infinity'::timestamp);`,
        options: {},
    };

    @links()
    defineRouting() {
        this.ScheduleTrigger.out(0).to(this.RunAlerts.in(0));
    }
}
