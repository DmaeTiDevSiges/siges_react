import React, { memo, useState } from 'react';
import { OrderVisit, OrderVisitTeam, VisitEvaluationSummary } from '../../../types';
import { Card } from '../../ui/Card';
import { RECORD_CARD_HOVER } from '../../ui/RecordCardHeader';
import { UserAvatar } from '../../ui/UserAvatar';
import { UserJobCode } from '../../ui/UserJobCode';
import { useTeamConflicts } from '../../../hooks/useTeamConflicts';
import { formatDateTime, getPriorityColor, getStatusConfig, getTextColorForBg } from '../../../utils/formatters';
import { VisitCostsFooter } from '../../ordersVisits/VisitCostsFooter';
import { IconButton } from '../../ui/IconButton';
import { useUiVersion } from '../../../contexts/UiVersionContext';
import { VisitCardHeader } from './VisitCardHeader';
import { VisitEvaluationChip } from './VisitEvaluationChip';
import { VisitReportPDFButton } from '../../reports/VisitReportPDFButton';
import { RevertFinancialApprovalButton } from '../../ordersVisits/RevertFinancialApprovalButton';
import { SubmitCostsButton } from '../../ordersVisits/SubmitCostsButton';
import { FinancialDecisionMenu } from '../../ordersVisits/FinancialDecisionMenu';
import { VisitCostsDetails, type VisitCostsDetailsKind } from '../../ordersVisits/VisitCostsDetails';

interface DashboardOrdersVisitsAdminListItemProps {
    visit: OrderVisit;
    teamMembers?: OrderVisitTeam[];
    /** Avaliação da visita; sem ela, nada aparece. */
    evaluation?: VisitEvaluationSummary;
    onClick?: () => void;
    /** Usuário pode estornar a aprovação financeira desta visita (gestor do contrato ou admin super). */
    canRevertFinancial?: boolean;
    /** Chamado depois de um estorno bem-sucedido (a tela recarrega a lista). */
    onFinancialReverted?: () => void;
    /** Usuário pode aprovar ou rejeitar os custos em análise desta visita (gestor do contrato ou admin super). */
    canDecideFinancial?: boolean;
    /** Usuário pode enviar os custos desta visita para análise (permissão de custos). */
    canSubmitCosts?: boolean;
    /** Chamado depois do envio para análise (a tela recarrega a lista). */
    onCostsSubmitted?: () => void;
    /** Usuário logado (registrado no envio, na aprovação ou na rejeição). */
    currentUserId?: string;
    /** Chamado depois de aprovar ou rejeitar pelo menu do total (a tela recarrega a lista). */
    onFinancialDecided?: () => void;
    /** Caixas Serviços e Transp. do rodapé abrem os lançamentos da visita no próprio card. */
    showCostsDetails?: boolean;
    /** Clique num item da lista de custos: abre a visita na aba Serviços ou Transporte. */
    onOpenVisitTab?: (tab: 'services' | 'transport') => void;
    /** Card da visita aberta antes da volta à lista: borda destacada até abrir outro card. */
    isHighlighted?: boolean;
    /** Clique num item de material: abre o relatório do ativo (ova) do material. */
    onOpenAssetReport?: (ovaId: string) => void;
    /** Detalhe de custos aberto ao montar (volta da visita). */
    initialOpenDetails?: VisitCostsDetailsKind | null;
    /** Avisa a tela quando o detalhe de custos abre, troca ou fecha. */
    onOpenDetailsChange?: (kind: VisitCostsDetailsKind | null) => void;
}

const getStatusIcon = (statusId: number): { icon: string; bgColor: string; textColor: string; title: string } => {
    switch (statusId) {
        case 4: // Agendada
            return {
                icon: 'calendar_today',
                bgColor: 'bg-blue-50 dark:bg-blue-900/30',
                textColor: 'text-blue-500 dark:text-blue-400',
                title: 'Agendada'
            };
        case 5: // Execução
            return {
                icon: 'play_arrow',
                bgColor: 'bg-emerald-50 dark:bg-emerald-900/30',
                textColor: 'text-emerald-500 dark:text-emerald-400',
                title: 'Execução'
            };
        case 6: // Suspensa
            return {
                icon: 'pause',
                bgColor: 'bg-amber-50 dark:bg-amber-900/30',
                textColor: 'text-amber-500 dark:text-amber-400',
                title: 'Suspensa'
            };
        case 8: // Concluída
            return {
                icon: 'stop_circle',
                bgColor: 'bg-slate-50 dark:bg-slate-900/30',
                textColor: 'text-slate-500 dark:text-slate-400',
                title: 'Concluída'
            };
        default:
            return {
                icon: 'circle',
                bgColor: 'bg-slate-50 dark:bg-slate-900/30',
                textColor: 'text-slate-500 dark:text-slate-400',
                title: 'Status desconhecido'
            };
    }
};

const StatusIcon: React.FC<{ statusId: number }> = ({ statusId }) => {
    const status = getStatusIcon(statusId);
    return (
        <div
            className={`w-10 h-10 rounded-lg flex items-center justify-center transition-all shadow-sm ${status.bgColor}`}
            title={status.title}
        >
            <span className={`material-symbols-outlined text-[20px] ${status.textColor}`}>
                {status.icon}
            </span>
        </div>
    );
};

/** Data e hora: sem espaço na linha, a hora inteira desce para baixo da data. */
const DateTimeText: React.FC<{ value: string | null | undefined }> = ({ value }) => {
    const [date, ...time] = formatDateTime(value).split(' ');
    return (
        <span className="min-w-0 leading-tight tabular-nums">
            <span className="whitespace-nowrap">{date}</span>
            {time.length > 0 && <> <span className="whitespace-nowrap">{time.join(' ')}</span></>}
        </span>
    );
};

const DashboardOrdersVisitsAdminListItem: React.FC<DashboardOrdersVisitsAdminListItemProps> = ({
    visit,
    teamMembers = [],
    evaluation,
    onClick,
    canRevertFinancial = false,
    onFinancialReverted,
    canDecideFinancial = false,
    canSubmitCosts = false,
    onCostsSubmitted,
    currentUserId,
    onFinancialDecided,
    showCostsDetails = false,
    onOpenVisitTab,
    onOpenAssetReport,
    isHighlighted = false,
    initialOpenDetails = null,
    onOpenDetailsChange
}) => {
    const { isV2 } = useUiVersion();
    const conflictOf = useTeamConflicts(visit, teamMembers);
    const [openDetails, setOpenDetails] = useState<VisitCostsDetailsKind | null>(initialOpenDetails);
    const toggleDetails = (kind: VisitCostsDetailsKind) => {
        const next = openDetails === kind ? null : kind;
        setOpenDetails(next);
        onOpenDetailsChange?.(next);
    };
    const showRevert = canRevertFinancial && visit.ovCostsStatus === 'approved' && !visit.isFiled;
    const showDecide = canDecideFinancial && visit.ovCostsStatus === 'waiting' && !visit.isFiled && !!currentUserId;
    const showSubmit = canSubmitCosts && visit.ovProcessingId === 5 && (visit.ovCostsStatus ?? 'pending') === 'pending' && !visit.isFiled;

    return (
        <Card
            id={`visit-admin-item-${visit.id}`}
            onClick={onClick}
            highlighted={isHighlighted}
            className={`group relative bg-white dark:bg-[#0f172a] rounded-[24px]! p-5 transition-all cursor-pointer border-none! shadow-lg dark:shadow-2xl hover:shadow-primary/10 dark:hover:bg-brand-soft flex flex-col ${isV2 ? 'gap-4' : 'gap-6'} ${isHighlighted
                // Contorno próprio: o do realce apagaria a marca da visita de onde se voltou.
                ? 'group/card hover:bg-brand-soft ring-2 ring-primary ring-offset-2 ring-offset-background-light dark:ring-offset-background-dark'
                : RECORD_CARD_HOVER}`}
        >
            {/* Top Row: Badge, Value and Progress */}
            {isV2 ? <VisitCardHeader visit={visit} evaluation={evaluation} /> : (
            <div className="flex items-start justify-between">
                <div className="flex flex-col gap-3">
                    {/* ID Badge */}
                    <div
                        className={`relative flex flex-col gap-0.5 px-4 py-3 rounded-[16px] shadow-lg transform transition-transform group-hover:scale-105 min-w-[140px] ${getTextColorForBg(getPriorityColor(visit.priorityColor || visit.priorityCode || 'AT'))} overflow-hidden`}
                        style={{ backgroundColor: getPriorityColor(visit.priorityColor || visit.priorityCode || 'AT') }}
                    >
                        <span className="text-[20px] font-black leading-none tracking-tight">{visit.ovMask}</span>
                        <div className="flex justify-between items-center w-full mt-1">
                            <span className="text-[9px] font-bold opacity-90 uppercase tracking-tighter">
                                {[visit.typeCode, visit.typeSubCode, visit.objectCode].filter(Boolean).join('/') || 'OS'}
                            </span>
                            <span className="text-[9px] font-black opacity-80 uppercase">
                                {visit.priorityCode || 'AT'}
                            </span>
                        </div>
                    </div>
                </div>

                {/* Progress and Action */}
                <div className="flex items-center gap-3">
                    <div onClick={(e) => e.stopPropagation()}>
                        <VisitReportPDFButton visitId={visit.id} visitMask={visit.ovMask || ''} variant="action" />
                    </div>

                    {/* OS Status Info */}
                    {visit.ovOStatusId !== 8 && (
                        <div className="flex flex-col items-end text-right mr-1">
                            <span className="text-[10px] font-black uppercase text-slate-700 dark:text-white">
                                {visit.ovOStatusDescription || (visit.ovOStatusId ? getStatusConfig(visit.ovOStatusId).label : '')}
                            </span>
                            {visit.ovOStatusId === 6 && visit.ovOSuspendedReasonDescription && (
                                <span className="text-[9px] font-bold text-slate-500 dark:text-white uppercase max-w-[150px] leading-tight mt-0.5 line-clamp-2" title={visit.ovOSuspendedReasonDescription}>
                                    {visit.ovOSuspendedReasonDescription}
                                </span>
                            )}
                        </div>
                    )}

                    {visit.ovOStatusId && <StatusIcon statusId={visit.ovOStatusId} />}
                    <button
                        className={`w-10 h-10 rounded-xl flex items-center justify-center transition-all shadow-sm ${visit.ovProcessingId === 1 ? 'bg-slate-100 dark:bg-slate-800 text-slate-400' :
                            visit.ovProcessingId === 2 ? 'bg-indigo-50 dark:bg-indigo-900/30 text-indigo-500' :
                                visit.ovProcessingId === 3 ? 'bg-amber-50 dark:bg-amber-900/30 text-amber-500' :
                                    visit.ovProcessingId === 4 ? 'bg-red-50 dark:bg-red-900/30 text-red-500' :
                                        'bg-emerald-50 dark:bg-emerald-900/30 text-emerald-500'
                            }`}
                        title={visit.processingDescription}
                    >
                        <span className="material-symbols-outlined text-[20px]">
                            {visit.ovProcessingId === 2 ? 'assignment_turned_in' :
                                visit.ovProcessingId === 3 ? 'verified' :
                                    visit.ovProcessingId === 4 ? 'cancel' :
                                        visit.ovProcessingId === 5 ? 'check_circle' :
                                            'edit_note'}
                        </span>
                    </button>
                </div>
            </div>
            )}

            {/* No estilo Novo, a avaliação fica junto das situações do topo. */}
            {!isV2 && evaluation && <ul className="flex"><VisitEvaluationChip evaluation={evaluation} /></ul>}

            {/* Content Row: Info */}
            <div className="flex flex-col gap-1.5 min-w-0 flex-1">
                {visit.clientName && (
                    <span className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest leading-none">
                        {visit.clientName}
                    </span>
                )}
                <h3 className="text-xl font-bold text-slate-900 dark:text-white leading-tight group-hover:text-brand transition-colors">
                    {visit.unitDescription}
                </h3>
                <div className="flex items-center gap-2">
                    <span className="text-[11px] font-black text-slate-400 uppercase tracking-tight">
                        {visit.assetTagDescription ? (
                            `${visit.assetTagDescription}${visit.assetTagSubDescription ? ` / ${visit.assetTagSubDescription}` : ''}`
                        ) : (
                            visit.systemDescription || 'SISTEMA'
                        )}
                    </span>

                </div>
                <p className="text-sm text-slate-600 dark:text-slate-300 mt-2 leading-tight">
                    {visit.requestedServices || 'Sem descrição do serviço'}
                </p>
            </div>

            {/* Bottom Group: Team and Footer pushed to bottom */}
            <div className="flex flex-col gap-6 mt-auto">
                {/* Team Section */}
                <div className="flex flex-col gap-2">
                    <div className="flex justify-between items-center w-full">
                        <span className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest leading-none">
                            { (visit.teamCode || 'EQ.RESPONSAVEL').toUpperCase() }
                        </span>
                        {visit.contractDescription && (
                            <span className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest leading-none">
                                {visit.contractDescription.toUpperCase()}
                            </span>
                        )}
                    </div>
                    <div className="flex flex-wrap gap-3">
                        {teamMembers.map((member) => (
                            <div key={member.userId} className="flex flex-col items-center gap-2 group/avatar relative">
                                <div className="relative">
                                    <UserAvatar
                                        name={member.userName || ''}
                                        src={member.userAvatarUrl}
                                        size="md"
                                        visitOpen={Number(visit.ovStatusId) === 1}
                                    />
                                    {conflictOf(member.userId) && (
                                        <span
                                            title={`Também está na visita em aberto ${conflictOf(member.userId)}`}
                                            aria-label={`Conflito: também está na visita em aberto ${conflictOf(member.userId)}`}
                                            className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-amber-500 text-white shadow"
                                        >
                                            <span className="material-symbols-outlined text-[14px]" aria-hidden="true">warning</span>
                                        </span>
                                    )}
                                </div>
                                <div className="flex flex-col items-center">
                                    <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                                        {member.userName?.split(' ')[0]}
                                    </span>
                                    <UserJobCode member={member} className="w-14 text-center" />
                                </div>
                            </div>
                        ))}
                    </div>
                    {visit.planDescription && (
                        <div className="flex justify-end mt-2">
                            <span className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest leading-none">
                                {visit.planDescription.toUpperCase()}
                            </span>
                        </div>
                    )}
                </div>

                {/* Footer Row: Timestamps and then Financial Breakdown */}
                <div className="pt-4 border-t border-slate-100 dark:border-slate-800/50 flex flex-col gap-5">
                    {/* 1. Timestamps Row */}
                    <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-slate-400 dark:text-slate-500">
                        <div className="flex min-w-0 items-center gap-2">
                            <span className="material-symbols-outlined shrink-0 text-[14px] opacity-50 max-[359px]:hidden!">calendar_today</span>
                            <DateTimeText value={visit.ovStartedAt} />
                        </div>
                        {(visit.ovStatusId !== 1 && visit.ovDurationHours && visit.ovDurationHours > 0) ? (
                            <div className="px-2 py-0.5 bg-slate-100 dark:bg-slate-800 rounded-full text-[10px] text-slate-500 dark:text-slate-400 shrink-0">
                                {visit.ovDurationHours.toFixed(1)} h
                            </div>
                        ) : (
                            <div className="w-4" /> /* Spacer if hidden to maintain layout */
                        )}
                        <div className="flex min-w-0 items-center gap-2">
                            <span className="material-symbols-outlined shrink-0 text-[14px] opacity-50 max-[359px]:hidden!">event_available</span>
                            <DateTimeText value={visit.ovEndedAt} />
                        </div>
                    </div>

                    {/* 2. Financial Breakdown Cards Row (at the very bottom) */}
                    <VisitCostsFooter
                        servicesValue={visit.servicesValue}
                        materialsValue={visit.materialsValue}
                        vehiclesValue={visit.vehiclesValue}
                        totalValue={visit.totalValue}
                        processingId={visit.ovProcessingId}
                        costsStatus={visit.ovCostsStatus}
                        rejectionReason={visit.ovCostsRejectionReason}
                        totalIcon={showRevert
                            ? <RevertFinancialApprovalButton visitId={visit.id} onReverted={() => onFinancialReverted?.()} />
                            : showDecide && currentUserId
                                ? <FinancialDecisionMenu visit={visit} userId={currentUserId} onDone={() => onFinancialDecided?.()} />
                                : showSubmit && currentUserId
                                    ? <SubmitCostsButton visit={visit} userId={currentUserId} onSubmitted={() => onCostsSubmitted?.()} />
                                    : undefined}
                        onToggleDetails={showCostsDetails ? toggleDetails : undefined}
                        openDetails={openDetails}
                    />
                    {showCostsDetails && openDetails && (
                        // O card inteiro abre a visita: clique no detalhe para aqui.
                        <div onClick={(e) => e.stopPropagation()}>
                            <VisitCostsDetails
                                visitId={visit.id}
                                kind={openDetails}
                                onItemClick={openDetails === 'materials'
                                    ? (onOpenAssetReport ? (ovaId?: string) => { if (ovaId) onOpenAssetReport(ovaId); } : undefined)
                                    : (onOpenVisitTab
                                        ? () => onOpenVisitTab(openDetails === 'services' ? 'services' : 'transport')
                                        : undefined)}
                            />
                        </div>
                    )}
                </div>
            </div>
        </Card>
    );
};

export default memo(DashboardOrdersVisitsAdminListItem);
