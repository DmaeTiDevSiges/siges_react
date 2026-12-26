import React, { useState } from 'react';
import type { Order, User } from '../../types';
import { formatDateTime, getPriorityColor } from '../../utils/formatters';
import { priorityLabel, situationText } from '../../utils/orderAttention';
import { Button } from '../ui/Button';
import { CompanyAvatar } from '../ui/CompanyAvatar';
import { FollowButton, orderSituation, sentenceCase } from '../ui/RecordCardHeader';
import { SyncStatusButton } from '../serviceRequests/SyncStatusButton';
import { OrderActionManager } from './OrderActionManager';
import { OrderAge } from './OrderAge';

/** Visão em Lista das SS e OS (estilo Novo): uma linha por registro no computador, blocos baixos no celular. */

/** Quantas linhas aparecem antes de "Mostrar todas": as seções de baixo continuam por perto. */
const INITIAL_ROWS = 15;

const COLUMNS = 'xl:grid xl:grid-cols-[150px_minmax(0,1.2fr)_minmax(0,2fr)_minmax(0,1.4fr)_minmax(0,1fr)_160px] xl:items-center xl:gap-4';

/** Título da última coluna em cada seção. Encerradas mostram a data; as demais, a idade. `period` mistura situações: mostra a data do pedido. */
const LAST_COLUMN = { unscheduled: 'Idade', open: 'Idade', done: 'Concluída em', canceled: 'Cancelada em', period: 'Solicitada em' };

interface OrdersListProps {
    label: string;
    record: 'SS' | 'OS';
    phase: keyof typeof LAST_COLUMN;
    orders: Order[];
    currentUser?: User | null;
    onSelect?: (order: Order) => void;
    /** OS: depois de uma ação do menu. */
    onSuccess?: () => void;
    onEdit?: (order: Order) => void;
    /** SS */
    followedIds?: string[];
    onToggleFollow?: (id: string) => void;
    onGenerateOS?: (order: Order) => void;
    /** SS aberta: botão de recalcular a situação (super admin). */
    onStatusSynced?: () => void;
}

const join = (parts: (string | undefined | null)[], separator: string) => parts.filter(Boolean).join(separator);

export const OrdersList: React.FC<OrdersListProps> = ({ label, record, phase, orders, currentUser, onSelect, onSuccess, onEdit, followedIds = [], onToggleFollow, onGenerateOS, onStatusSynced }) => {
    const [showAll, setShowAll] = useState(false);
    const isSS = record === 'SS';
    const isUnscheduled = phase === 'unscheduled';
    const isClosed = phase === 'done' || phase === 'canceled';
    const canSync = isSS && !!onStatusSynced && currentUser?.isAdminSuper === true;
    // No período, quem controla a quantidade é o carregamento ao rolar da tela.
    const isLimited = phase !== 'period' && orders.length > INITIAL_ROWS;
    const visible = showAll || !isLimited ? orders : orders.slice(0, INITIAL_ROWS);
    const actionsWidth = isUnscheduled ? 'xl:w-[148px]' : 'xl:w-9';
    const hasActions = !isSS || isUnscheduled || canSync;

    return (
        <div className="mt-2 overflow-hidden rounded-card bg-surface">
            <div aria-hidden="true" className="hidden items-center gap-3 border-b border-line px-4 py-2 text-caption font-semibold text-fg-muted xl:flex">
                <span className="w-1.5 shrink-0" />
                {!isSS && <span className="w-8 shrink-0" />}
                <div className={`min-w-0 flex-1 ${COLUMNS}`}>
                    <span>Número</span><span>Unidade</span><span>Serviço</span>
                    <span>{isUnscheduled ? 'Solicitante' : 'Situação'}</span><span>Equipe</span>
                    <span>{LAST_COLUMN[phase]}</span>
                </div>
                {hasActions && <span className={`shrink-0 ${actionsWidth}`} />}
            </div>
            <ul aria-label={label} className="divide-y divide-line">
                {visible.map(order => {
                    const situation = isUnscheduled ? null : orderSituation(order.statusId);
                    const reason = phase === 'canceled' || Number(order.statusId) === 7 ? order.cancelReasonDescription?.trim()
                        : Number(order.statusId) === 6 ? order.suspendedReasonDescription?.trim() : '';
                    const situationLabel = join([sentenceCase(situationText(order) || situation?.label || ''), reason && sentenceCase(reason)], ' · ');
                    const types = isSS
                        ? join(['SS', order.typeCode], ' ')
                        : join([order.typeCode, order.typeSubCode, order.objectCode], '/') || 'OS';
                    const sector = join([order.unitAssetTagDescription, order.assetTagSubDescription || order.unitAssetTagSubDescription], ' / ');
                    const company = order.providerCompanyName?.trim();
                    const team = isSS ? order.requesterTeamCode : join([order.teamCode, order.teamLeaderNameShort], ' · ');
                    return (
                        <li
                            key={order.id}
                            id={`${isSS ? 'service-request' : 'order'}-${order.id}`}
                            onClick={() => onSelect?.(order)}
                            className="group/row flex cursor-pointer items-center gap-3 px-4 py-3 transition-colors duration-150 hover:bg-brand-soft xl:py-1.5"
                            style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 56px' }}
                        >
                            <span aria-hidden="true" className="w-1.5 shrink-0 origin-left self-stretch rounded-full transition-transform duration-150 group-hover/row:scale-x-[1.8] motion-reduce:transition-none" style={{ backgroundColor: getPriorityColor(order.priorityColor || order.priorityCode || 'AT') }} />
                            {/* Sem empresa definida, o espaço fica vazio para as colunas não desalinharem. */}
                            {!isSS && (company ? (
                                <span role="img" aria-label={`Empresa responsável: ${company}`} title={company} className="shrink-0">
                                    <CompanyAvatar src={order.providerLogo || undefined} name={company} size="xs" className="h-8! w-8! rounded-lg!" />
                                </span>
                            ) : <span aria-hidden="true" className="w-8 shrink-0" />)}
                            <div className={`flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 text-caption text-fg-muted ${COLUMNS}`}>
                                <div className="w-full min-w-0 xl:w-auto">
                                    <button
                                        type="button"
                                        onClick={e => { e.stopPropagation(); onSelect?.(order); }}
                                        className="block max-w-full cursor-pointer truncate rounded text-left text-body font-semibold tabular-nums text-fg transition-colors duration-150 group-hover/row:text-brand focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                    >
                                        {order.orderMask}
                                    </button>
                                    <p className="truncate">{types}{order.priorityCode && <> · <span className="sr-only">Prioridade </span>{priorityLabel(order.priorityCode)}</>}</p>
                                </div>
                                <div className="w-full min-w-0 xl:w-auto">
                                    <p className="truncate text-label font-semibold text-fg" title={order.unitDescription}>{order.unitDescription || order.typeDescription}</p>
                                    {sector && <p className="truncate" title={sector}>{sector}</p>}
                                </div>
                                <p className="line-clamp-2 w-full min-w-0 text-fg xl:w-auto" title={order.requestedServices}>{order.requestedServices || 'Sem descrição'}</p>
                                {isUnscheduled ? (
                                    <div className="w-full min-w-0 xl:w-auto">
                                        <p className="truncate">{join([order.requesterName, order.requesterPhone], ' · ')}</p>
                                    </div>
                                ) : (
                                    <p title={situationLabel} className="flex min-w-0 max-w-full items-center gap-1 font-semibold text-fg">
                                        {situation && <span aria-hidden="true" className={`material-symbols-outlined shrink-0 text-[18px] ${situation.iconColor}`}>{situation.icon}</span>}
                                        <span className="line-clamp-2 min-w-0">{situationLabel}</span>
                                    </p>
                                )}
                                <p className="hidden min-w-0 truncate xl:block" title={team}>{team}</p>
                                <div className="min-w-0">
                                    {phase === 'period' ? formatDateTime(order.requestedAt) : isClosed ? formatDateTime(order.statusAt) : <OrderAge date={order.requestedAt} prefix="Aberta" />}
                                </div>
                            </div>
                            {hasActions && <div onClick={e => e.stopPropagation()} className={`flex shrink-0 flex-col items-end justify-end gap-1 xl:flex-row xl:items-center ${actionsWidth}`}>
                                {isUnscheduled ? <>
                                    {onToggleFollow && <FollowButton isFollowed={followedIds.includes(order.id)} onToggle={() => onToggleFollow(order.id)} />}
                                    {onGenerateOS && <Button size="sm" variant="secondary" className="whitespace-nowrap" onClick={() => onGenerateOS(order)}>Gerar OS</Button>}
                                </> : isSS ? <SyncStatusButton orderId={order.id} onSynced={onStatusSynced} /> : <OrderActionManager order={order} currentUser={currentUser ?? null} onSuccess={onSuccess} onEdit={onEdit} />}
                            </div>}
                        </li>
                    );
                })}
            </ul>
            {isLimited && (
                <button
                    type="button"
                    aria-expanded={showAll}
                    onClick={() => setShowAll(prev => !prev)}
                    className="h-11 w-full cursor-pointer border-t border-line text-label font-semibold text-primary hover:bg-surface-2 focus:outline-none focus-visible:bg-surface-2"
                >
                    {showAll ? 'Mostrar menos' : `Mostrar todas (${orders.length})`}
                </button>
            )}
        </div>
    );
};
