import React, { useState } from 'react';
import type { OrderVisitTeam, VisitChatSummary, VisitEvaluationSummary } from '../../../types';
import { useTeamConflicts } from '../../../hooks/useTeamConflicts';
import { formatCurrency, getPriorityColor } from '../../../utils/formatters';
import { priorityLabel } from '../../../utils/orderAttention';
import { COSTS_STAGES } from '../../ordersVisits/VisitCostsFooter';
import { VisitCostsDetails, type VisitCostsDetailsKind } from '../../ordersVisits/VisitCostsDetails';
import { VisitReportPDFButton } from '../../reports/VisitReportPDFButton';
import { CompanyAvatar } from '../../ui/CompanyAvatar';
import { orderSituation, sentenceCase, TONES } from '../../ui/RecordCardHeader';
import { UserAvatar } from '../../ui/UserAvatar';
import { VISIT_SITUATIONS } from './VisitCardHeader';
import { chatMessagesLabel } from './VisitChatChip';
import { visitPeriodChunks } from './VisitPeriod';
import { visitCostsAction, type VisitCostsActionProps } from './visitCostsAction';
import type { OrderVisitExtended } from './visitTypes';

/** Gestão > Visitas em lista: uma linha por visita. Só para telas largas (ver useVisitsLayout). */

const COLUMNS = 'grid min-w-0 flex-1 grid-cols-[136px_minmax(0,1.2fr)_minmax(0,1.6fr)_minmax(0,1.3fr)_minmax(0,1fr)_148px_124px] items-center gap-3';
const MAX_AVATARS = 3;
const SUSPENDED = 6;

const COST_KINDS: { kind: VisitCostsDetailsKind; label: string; value: (visit: OrderVisitExtended) => number }[] = [
    { kind: 'services', label: 'Serviços', value: v => Number(v.servicesValue) || 0 },
    { kind: 'materials', label: 'Materiais', value: v => Number(v.materialsValue) || 0 },
    { kind: 'vehicles', label: 'Transporte', value: v => Number(v.vehiclesValue) || 0 },
];

const join = (parts: (string | undefined | null)[], separator: string) => parts.filter(Boolean).join(separator);

/** Avaliação e chat na linha: só ícone e número; o texto completo fica no nome acessível e na dica. */
const Mark: React.FC<{ icon: string; label: string; tone: string; children: React.ReactNode }> = ({ icon, label, tone, children }) => (
    <span role="img" aria-label={label} title={label} className="flex items-center gap-0.5 font-semibold tabular-nums text-fg">
        <span aria-hidden="true" className={`material-symbols-outlined text-[16px]! ${tone}`}>{icon}</span>
        {children}
    </span>
);

export interface VisitsListRowProps extends VisitCostsActionProps {
    visit: OrderVisitExtended;
    teamMembers?: OrderVisitTeam[];
    /** Avaliação da visita; sem ela, nada aparece. */
    evaluation?: VisitEvaluationSummary;
    /** Mensagens do chat; sem elas, nada aparece. */
    chat?: VisitChatSummary;
    onOpen: () => void;
    /** Clique num item dos custos: abre a visita na aba Serviços ou Transporte. */
    onOpenVisitTab?: (tab: 'services' | 'transport') => void;
    /** Clique num item de material: abre o relatório do ativo (ova) do material. */
    onOpenAssetReport?: (ovaId: string) => void;
    /** Visita aberta antes da volta à lista. */
    isHighlighted?: boolean;
    /** Custos abertos ao montar (volta da visita ou troca de visão). */
    initialOpenDetails?: VisitCostsDetailsKind | null;
    onOpenDetailsChange?: (kind: VisitCostsDetailsKind | null) => void;
}

const VisitTeam: React.FC<{ visit: OrderVisitExtended; members: OrderVisitTeam[] }> = ({ visit, members }) => {
    const conflictOf = useTeamConflicts(visit, members);
    // Quem está em conflito vem primeiro: o alerta não pode ficar escondido no "+N".
    const ordered = [...members].sort((a, b) => Number(!!conflictOf(b.userId)) - Number(!!conflictOf(a.userId)));
    const hidden = ordered.slice(MAX_AVATARS);
    return (
        <div className="flex min-w-0 flex-col gap-1">
            {members.length > 0 && (
                <div className="flex items-center gap-1">
                    {ordered.slice(0, MAX_AVATARS).map(member => {
                        const conflict = conflictOf(member.userId);
                        const label = join([member.userName, conflict && `Conflito: também está na visita em aberto ${conflict}`], ' · ');
                        return (
                            <span key={member.userId} role="img" aria-label={label} title={label} className="relative shrink-0">
                                <UserAvatar name={member.userName || ''} src={member.userAvatarUrl} size="xs" ringWidth={2} visitOpen={Number(visit.ovStatusId) === 1} />
                                {conflict && (
                                    <span aria-hidden="true" className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-amber-500 text-white">
                                        <span className="material-symbols-outlined text-[12px]!">warning</span>
                                    </span>
                                )}
                            </span>
                        );
                    })}
                    {hidden.length > 0 && <span title={join(hidden.map(m => m.userName), ', ')} className="font-semibold text-fg">+{hidden.length}</span>}
                </div>
            )}
            <p className="truncate" title={visit.teamCode}>{visit.teamCode}</p>
        </div>
    );
};

export const VisitsListRow: React.FC<VisitsListRowProps> = ({
    visit, teamMembers = [], evaluation, chat, onOpen, onOpenVisitTab, onOpenAssetReport, isHighlighted = false, initialOpenDetails = null, onOpenDetailsChange, ...actionProps
}) => {
    const [isOpen, setIsOpen] = useState(!!initialOpenDetails);
    const situation = VISIT_SITUATIONS[Number(visit.ovProcessingId)];
    const order = orderSituation(visit.ovOStatusId);
    const reason = Number(visit.ovOStatusId) === SUSPENDED ? visit.ovOSuspendedReasonDescription?.trim() : '';
    const orderLabel = order ? join([sentenceCase(visit.ovOStatusDescription || order.label), reason && sentenceCase(reason)], ' · ') : '';
    const types = join([visit.typeCode, visit.typeSubCode, visit.objectCode], '/') || 'OS';
    const sector = visit.assetTagDescription ? join([visit.assetTagDescription, visit.assetTagSubDescription], ' / ') : visit.systemDescription;
    const company = visit.providerCompanyName?.trim();
    const [day, ...times] = visitPeriodChunks(visit.ovStartedAt, visit.ovEndedAt, visit.ovStatusId !== 1 ? visit.ovDurationHours : undefined);

    const isFinancial = visit.ovProcessingId === 5;
    const stage = isFinancial ? COSTS_STAGES[visit.ovCostsStatus || 'pending'] : undefined;
    const rejection = isFinancial && visit.ovCostsStatus === 'rejected' ? visit.ovCostsRejectionReason?.trim() || '' : '';
    const action = visitCostsAction(visit, actionProps);
    const costs = COST_KINDS.filter(({ value }) => value(visit) > 0);
    const canExpand = costs.length > 0 || !!rejection;
    const panelId = `visit-costs-${visit.id}`;

    const toggleCosts = (e: React.MouseEvent) => {
        e.stopPropagation();
        const next = !isOpen;
        setIsOpen(next);
        onOpenDetailsChange?.(next ? costs[0]?.kind ?? null : null);
    };

    return (
        <li
            id={`visit-admin-item-${visit.id}`}
            onClick={onOpen}
            className={`group/row cursor-pointer transition-colors duration-150 last:rounded-b-card hover:bg-brand-soft ${isHighlighted ? 'bg-brand-soft ring-2 ring-inset ring-primary' : ''}`}
        >
            <div className="flex items-center gap-3 px-4 py-1.5">
                <span aria-hidden="true" className="w-1.5 shrink-0 origin-left self-stretch rounded-full transition-transform duration-150 group-hover/row:scale-x-[1.8] motion-reduce:transition-none" style={{ backgroundColor: getPriorityColor(visit.priorityColor || visit.priorityCode || 'AT') }} />
                {/* Sem empresa definida, o espaço fica vazio para as colunas não desalinharem. */}
                {company ? (
                    <span role="img" aria-label={`Empresa responsável: ${company}`} title={company} className="shrink-0">
                        <CompanyAvatar src={visit.providerLogo || undefined} name={company} size="xs" className="h-8! w-8! rounded-lg!" />
                    </span>
                ) : <span aria-hidden="true" className="w-8 shrink-0" />}
                <div className={`${COLUMNS} text-caption text-fg-muted`}>
                    <div className="min-w-0">
                        <button
                            type="button"
                            onClick={e => { e.stopPropagation(); onOpen(); }}
                            className="block max-w-full cursor-pointer truncate rounded text-left text-body font-semibold tabular-nums text-fg transition-colors duration-150 group-hover/row:text-brand focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                            {visit.ovMask || 'Sem número'}
                        </button>
                        <p className="truncate" title={join([types, visit.priorityCode && `Prioridade ${priorityLabel(visit.priorityCode)}`], ' · ')}>{types}{visit.priorityCode && <> · <span className="sr-only">Prioridade </span>{priorityLabel(visit.priorityCode)}</>}</p>
                    </div>
                    <div className="min-w-0">
                        <p className="truncate text-label font-semibold text-fg" title={visit.unitDescription}>{visit.unitDescription}</p>
                        {sector && <p className="truncate" title={sector}>{sector}</p>}
                    </div>
                    <p className="line-clamp-2 min-w-0 text-fg" title={visit.requestedServices}>{visit.requestedServices || 'Sem descrição do serviço'}</p>
                    <div className="flex min-w-0 flex-col items-start gap-0.5">
                        {situation && (
                            <p className="flex max-w-full items-center gap-1 font-semibold text-fg">
                                <span aria-hidden="true" className={`material-symbols-outlined shrink-0 text-[18px] ${situation.iconColor}`}>{situation.icon}</span>
                                <span className="truncate">{sentenceCase(visit.processingDescription || situation.label)}</span>
                            </p>
                        )}
                        {orderLabel && <p className="line-clamp-2 max-w-full" title={`OS: ${orderLabel}`}>OS: {orderLabel}</p>}
                        {(evaluation || chat) && (
                            <div className="flex items-center gap-3">
                                {evaluation && (
                                    <Mark
                                        icon="rate_review"
                                        tone={evaluation.failed > 0 ? TONES.red.iconColor : TONES.green.iconColor}
                                        label={`Avaliação: ${evaluation.total - evaluation.failed} de ${evaluation.total} cumpridos`}
                                    >
                                        {evaluation.total - evaluation.failed}/{evaluation.total}
                                    </Mark>
                                )}
                                {chat && (
                                    <Mark
                                        icon="forum"
                                        tone={visit.chatStatus === 'closed' ? TONES.neutral.iconColor : TONES.blue.iconColor}
                                        label={join([`Chat: ${chatMessagesLabel(chat)}`, visit.chatStatus === 'closed' && 'encerrado'], ' · ')}
                                    >
                                        {chat.messages}
                                    </Mark>
                                )}
                            </div>
                        )}
                    </div>
                    <VisitTeam visit={visit} members={teamMembers} />
                    <div className="min-w-0 tabular-nums">
                        <p className="text-fg">{day}</p>
                        {times.length > 0 && (
                            // Só quebra entre uma informação e outra, nunca no meio.
                            <p>{times.map((chunk, i) => <React.Fragment key={chunk}>{i > 0 && ' · '}<span className="whitespace-nowrap">{chunk}</span></React.Fragment>)}</p>
                        )}
                    </div>
                    <div className="flex min-w-0 flex-col items-end gap-1 text-right">
                        {canExpand ? (
                            <button
                                type="button"
                                aria-expanded={isOpen}
                                aria-controls={panelId}
                                aria-label={`Custos da visita: ${formatCurrency(visit.totalValue || 0)}`}
                                onClick={toggleCosts}
                                className="flex min-h-8 cursor-pointer items-center rounded text-label font-semibold tabular-nums text-fg hover:text-brand focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                            >
                                {formatCurrency(visit.totalValue || 0)}
                                <span aria-hidden="true" className={`material-symbols-outlined text-[18px]! transition-transform ${isOpen ? 'rotate-180' : ''}`}>expand_more</span>
                            </button>
                        ) : <p className="text-label font-semibold tabular-nums text-fg">{formatCurrency(visit.totalValue || 0)}</p>}
                        {(stage || action) && (
                            <div title={rejection ? `Motivo: ${rejection}` : undefined} className={`flex items-center gap-1 ${stage?.text ?? ''}`}>
                                {/* A enviar: o próprio botão já diz. */}
                                {stage && !(action && stage === COSTS_STAGES.pending) && <span className="whitespace-nowrap">{sentenceCase(stage.label.replace(/^Total /, ''))}</span>}
                                {action}
                            </div>
                        )}
                    </div>
                </div>
                <div className="shrink-0" onClick={e => e.stopPropagation()}>
                    <VisitReportPDFButton visitId={visit.id} visitMask={visit.ovMask || ''} compact className="min-h-11 min-w-11" />
                </div>
            </div>
            {canExpand && isOpen && (
                // A linha inteira abre a visita: clique nos custos para aqui.
                <div id={panelId} onClick={e => e.stopPropagation()} className="cursor-default px-4 pb-3 pl-[74px]">
                    {rejection && <p className="mb-2 text-caption text-red-700 dark:text-red-300">Motivo da rejeição: {rejection}</p>}
                    <div className="grid grid-cols-3 items-start gap-3">
                        {COST_KINDS.map(({ kind, label, value }) => (
                            <section key={kind} aria-label={label} className="min-w-0">
                                <h3 className="mb-1 flex justify-between gap-2 text-caption font-semibold text-fg">
                                    <span>{label}</span><span className="tabular-nums">{formatCurrency(value(visit))}</span>
                                </h3>
                                {value(visit) > 0 && (
                                    <VisitCostsDetails
                                        visitId={visit.id}
                                        kind={kind}
                                        onItemClick={kind === 'materials'
                                            ? (onOpenAssetReport ? (ovaId?: string) => { if (ovaId) onOpenAssetReport(ovaId); } : undefined)
                                            : (onOpenVisitTab ? () => onOpenVisitTab(kind === 'services' ? 'services' : 'transport') : undefined)}
                                    />
                                )}
                            </section>
                        ))}
                    </div>
                </div>
            )}
        </li>
    );
};

/** Moldura da lista: títulos das colunas e as linhas (VisitsListRow). Sem `overflow-hidden`: cortaria o menu de aprovar/rejeitar. */
export const VisitsList: React.FC<{ children: React.ReactNode }> = ({ children }) => (
    <div className="rounded-card bg-surface">
        <div aria-hidden="true" className="flex items-center gap-3 border-b border-line px-4 py-2 text-caption font-semibold text-fg-muted">
            <span className="w-1.5 shrink-0" /><span className="w-8 shrink-0" />
            <div className={COLUMNS}>
                <span>Número</span><span>Unidade</span><span>Serviço</span><span>Situação</span><span>Equipe</span><span>Período</span><span className="text-right">Total</span>
            </div>
            <span className="w-11 shrink-0" />
        </div>
        <ul aria-label="Visitas" className="divide-y divide-line">{children}</ul>
    </div>
);
