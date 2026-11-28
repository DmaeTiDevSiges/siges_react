import type { JobDirectory, OrderVisit, OrderVisitTeam, VisitApprovalJobs } from '../types';
import { jobById, jobOfMember } from './companyJobs';

/**
 * Cargos do relatório de visita: sempre os registrados na época (equipe e etapas do
 * quadro de aprovações).
 */
export const buildVisitReportJobs = ({ visit, team, approvals, directory }: {
    visit: OrderVisit;
    team: OrderVisitTeam[];
    /** `null` = não foi possível ler: o quadro sai sem cargos. */
    approvals: VisitApprovalJobs | null;
    directory: JobDirectory;
}) => {
    const leader =
        team.find(m => String(m.userId) === String(visit.ovTeamLeadId)) || team.find(m => m.isLeader);
    const description = (jobId?: string | null) => jobById(directory, jobId)?.description;

    return {
        team: team.map(member => ({ ...member, jobCode: jobOfMember(directory, member)?.code })),
        leader: {
            // `ovSignatureLeaderName` é o nome do ARQUIVO da assinatura, não da pessoa.
            signerName: leader?.userName || visit.teamLeaderName,
            signerJobCode: leader ? jobOfMember(directory, leader)?.code : undefined,
        },
        approvals: {
            reportedUserJob: description(approvals?.reported),
            revisedUserJob: description(approvals?.revised),
            disapprovedUserJob: description(approvals?.disapproved),
            approvedUserJob: description(approvals?.approved),
            approvedFiledUserJob: description(approvals?.approvedFiled),
        },
    };
};
