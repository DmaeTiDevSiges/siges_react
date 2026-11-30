import { buildVisitReportJobs } from './visitReportJobs';
import type { JobDirectory, OrderVisit, OrderVisitTeam, VisitApprovalJobs } from '../types';

const directory: JobDirectory = {
    jobs: [
        { id: '1', companyId: '1', code: 'COORD', description: 'Coordenador de Operações', isAvailable: true },
        { id: '2', companyId: '1', code: 'LID', description: 'Líder', isAvailable: true },
        { id: '3', companyId: '1', code: 'TEC', description: 'Técnico', isAvailable: true },
    ],
    // promovidos depois da visita: não pode aparecer no relatório
    userJobs: { '10': '1', '11': '1' },
};
const team = [
    { userId: '11', userName: 'Maria', isLeader: false, companyJobId: '3' },
    { userId: '10', userName: 'João', isLeader: true, companyJobId: '2' },
] as OrderVisitTeam[];
const visit = (over: Partial<OrderVisit> = {}) =>
    ({ ovTeamLeadId: '10', teamLeaderName: 'João S.', ...over }) as OrderVisit;
const none: VisitApprovalJobs = { reported: null, revised: null, disapproved: null, approved: null, approvedFiled: null };

describe('buildVisitReportJobs', () => {
    it('equipe com o cargo registrado, não o atual', () => {
        const result = buildVisitReportJobs({ visit: visit(), team, approvals: none, directory });
        expect(result.team.map(m => m.jobCode)).toEqual(['TEC', 'LID']);
    });

    it('líder é o da visita; imprime o nome curto e o cargo registrado', () => {
        const result = buildVisitReportJobs({ visit: visit(), team, approvals: none, directory });
        expect(result.leader).toEqual({ signerName: 'João', signerJobCode: 'LID' });
    });

    it('sem o líder da visita na equipe usa o membro marcado como líder', () => {
        const result = buildVisitReportJobs({ visit: visit({ ovTeamLeadId: '99' }), team, approvals: none, directory });
        expect(result.leader).toEqual({ signerName: 'João', signerJobCode: 'LID' });
    });

    it('sem membro líder usa o nome do líder da visita, sem cargo', () => {
        const result = buildVisitReportJobs({ visit: visit(), team: [], approvals: none, directory });
        expect(result.leader).toEqual({ signerName: 'João S.', signerJobCode: undefined });
    });

    it('o nome do arquivo da assinatura não é usado como nome', () => {
        const result = buildVisitReportJobs({
            visit: visit({ ovSignatureLeaderName: 'assinatura.png' }), team, approvals: none, directory,
        });
        expect(result.leader.signerName).toBe('João');
    });

    it('aprovações mostram a descrição do cargo registrado na etapa', () => {
        const result = buildVisitReportJobs({ visit: visit(), team, approvals: { ...none, approved: '1', reported: '2' }, directory });
        expect(result.approvals).toEqual({
            reportedUserJob: 'Líder', revisedUserJob: undefined, disapprovedUserJob: undefined,
            approvedUserJob: 'Coordenador de Operações', approvedFiledUserJob: undefined,
        });
    });

    it('sem as aprovações (falha na leitura) fica em branco, mesmo com cargo atual', () => {
        const result = buildVisitReportJobs({ visit: visit(), team, approvals: null, directory });
        expect(Object.values(result.approvals).every(v => v === undefined)).toBe(true);
    });
});
