import React, { useState, useEffect, useRef } from 'react';
import { ContractEvaluationRequirement, OrderVisitEvaluation, OrderVisit, User } from '../../types';
import { dataService } from '../../services/dataService';
import { toast } from 'sonner';
import { SearchInput } from '../../components/ui/SearchInput';
import { Textarea } from '../../components/ui/Textarea';
import { Loading } from '../../components/ui/Loading';
import { EmptyState } from '../../components/ui/EmptyState';
import { ConfirmDeleteModal } from '../../components/ui/ConfirmDeleteModal';

interface EvaluationItem {
    contractEvaluationId: string;
    requirementDescription: string;
    requirementCode?: string;
    weight: number;
    wasApplied: boolean;
    notes: string;
}

interface VisitEvaluationInlineProps {
    visitId: string;
    visit: OrderVisit | null;
    currentUser?: User | null;
    onRefresh?: () => void;
    onEvaluationCountChange?: (count: number) => void;
}

export const VisitEvaluationInline: React.FC<VisitEvaluationInlineProps> = ({ visitId, visit, currentUser, onRefresh, onEvaluationCountChange }) => {
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [requirements, setRequirements] = useState<ContractEvaluationRequirement[]>([]);
    const [evaluations, setEvaluations] = useState<EvaluationItem[]>([]);
    const [existingEvaluations, setExistingEvaluations] = useState<OrderVisitEvaluation[]>([]);
    const [searchTerm, setSearchTerm] = useState('');
    const [selectingId, setSelectingId] = useState<string | null>(null);
    const [pendingDelete, setPendingDelete] = useState<EvaluationItem | null>(null);
    const [canEvaluate, setCanEvaluate] = useState<boolean>(true);
    const [evaluationDeniedReason, setEvaluationDeniedReason] = useState<string>('');
    const notesTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
        if (visitId) {
            loadData();
        }
    }, [visitId]);

    useEffect(() => {
        return () => {
            if (notesTimeoutRef.current) clearTimeout(notesTimeoutRef.current);
        };
    }, []);

    const loadData = async () => {
        try {
            setLoading(true);
            const contractId = visit?.contractId || (visit as any)?.o_contract_id;
            if (contractId) {
                const reqData = await dataService.getContractEvaluationRequirements(contractId);
                setRequirements(reqData);
            }
            const evalData = await dataService.getVisitEvaluations(visitId);
            setExistingEvaluations(evalData);

            // Check evaluation permission
            if (currentUser?.id) {
                const permission = await dataService.canEvaluateVisit(visitId, currentUser.id);
                setCanEvaluate(permission.canEvaluate);
                setEvaluationDeniedReason(permission.reason || '');
            }
        } catch (error) {
            console.error('Error loading evaluation data:', error);
            toast.error('Erro ao carregar dados de avaliação');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        const initial = requirements.map(req => {
            const existing = existingEvaluations.find(
                e => e.contractEvaluationId === req.id
            );
            return {
                contractEvaluationId: req.id,
                requirementDescription: req.evaluationDescription || '',
                requirementCode: req.evaluationCode,
                weight: req.weight,
                wasApplied: existing?.wasApplied ?? false,
                notes: existing?.notes ?? '',
            };
        });
        setEvaluations(initial);
    }, [requirements, existingEvaluations]);

    const saveEvaluation = async (updatedEvaluations: EvaluationItem[], skipRefresh = false) => {
        if (!visitId) return;
        try {
            setSaving(true);
            await dataService.saveVisitEvaluations(
                visitId,
                updatedEvaluations.map(e => ({
                    contractEvaluationId: e.contractEvaluationId,
                    wasApplied: e.wasApplied,
                    notes: e.notes,
                })),
                visit?.ovTeamLeadId || ''
            );

            if (!skipRefresh && visit?.ovStatusId === 2 && visit?.ovTeamLeadId && visit?.ovEndedAt) {
                const endDate = new Date(visit.ovEndedAt);
                const year = endDate.getFullYear();
                const month = endDate.getMonth() + 1;
                dataService.recalculateLeaderScore(visit.ovTeamLeadId, year, month).catch(() => {});
            }

            if (!skipRefresh) {
                onRefresh?.();
            }
        } catch (error) {
            console.error('Error saving evaluation:', error);
            toast.error('Erro ao salvar avaliação');
        } finally {
            setSaving(false);
        }
    };

    const handleToggleEvaluation = async (index: number) => {
        const item = evaluations[index];
        setSelectingId(item.contractEvaluationId);
        const updated = evaluations.map((evalItem, i) =>
            i === index ? { ...evalItem, wasApplied: !evalItem.wasApplied } : evalItem
        );
        setEvaluations(updated);
        const newCount = updated.filter(e => e.wasApplied).length;
        onEvaluationCountChange?.(newCount);
        await saveEvaluation(updated, true);
        setSelectingId(null);
    };

    const handleNotesChange = (index: number, notes: string) => {
        const updated = evaluations.map((item, i) =>
            i === index ? { ...item, notes } : item
        );
        setEvaluations(updated);
        if (notesTimeoutRef.current) clearTimeout(notesTimeoutRef.current);
        notesTimeoutRef.current = setTimeout(() => {
            saveEvaluation(updated);
        }, 800);
    };

    const filteredRequirements = evaluations.filter(item =>
        item.requirementDescription.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (item.requirementCode && item.requirementCode.toLowerCase().includes(searchTerm.toLowerCase()))
    );

    const selectedItems = evaluations.filter(e => e.wasApplied);
    const totalScore = selectedItems.reduce((sum, e) => sum + e.weight, 0);

    if (loading) {
        return (
            <div className="flex justify-center items-center h-64">
                <Loading size="md" />
            </div>
        );
    }

    if (requirements.length === 0) {
        return (
            <EmptyState
                icon="rate_review"
                message="Nenhum requisito vinculado a este contrato"
            />
        );
    }

    // Show permission denied message
    if (!canEvaluate && evaluationDeniedReason) {
        return (
            <div className="space-y-4">
                <div className="text-center py-12 bg-white dark:bg-card-dark rounded-2xl border border-dashed border-slate-200 dark:border-slate-800">
                    <span className="material-symbols-outlined text-4xl text-slate-200 dark:text-slate-800 mb-2">
                        block
                    </span>
                    <p className="text-slate-400 dark:text-slate-500 text-sm font-medium">
                        {evaluationDeniedReason}
                    </p>
                </div>
            </div>
        );
    }

    const pointsLabel = (n: number) => `${n} ${n === 1 ? 'ponto' : 'pontos'}`;
    const showSearch = evaluations.length > 6;
    const maxScore = evaluations.reduce((sum, e) => sum + e.weight, 0);

    const handleRowClick = (item: EvaluationItem) => {
        if (selectingId) return;
        if (item.wasApplied) {
            // Desmarcar remove a observação junto: pede confirmação
            setPendingDelete(item);
            return;
        }
        const evalIndex = evaluations.findIndex(e => e.contractEvaluationId === item.contractEvaluationId);
        if (evalIndex >= 0) handleToggleEvaluation(evalIndex);
    };

    return (
        <div className="space-y-4">
            {/* Resumo */}
            <div className="grid grid-cols-2 gap-3">
                <div className="rounded-2xl border border-slate-200 dark:border-white/5 bg-white dark:bg-card-dark px-4 py-3">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Não cumpridos
                    </p>
                    <p className="mt-1 text-2xl font-black text-slate-900 dark:text-white leading-none">
                        {selectedItems.length}
                        <span className="ml-1 text-xs font-semibold text-slate-400">de {evaluations.length}</span>
                    </p>
                </div>
                <div className={`rounded-2xl border px-4 py-3 ${
                    totalScore > 0
                        ? 'border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10'
                        : 'border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10'
                }`}>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Pontuação
                    </p>
                    <p className={`mt-1 text-2xl font-black leading-none ${
                        totalScore > 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'
                    }`}>
                        {totalScore}
                        <span className="ml-1 text-xs font-semibold text-slate-400">de {maxScore} {maxScore === 1 ? 'ponto' : 'pontos'}</span>
                    </p>
                </div>
            </div>

            {/* Checklist de requisitos */}
            <section className="rounded-2xl border border-slate-200 dark:border-white/5 bg-white dark:bg-card-dark overflow-hidden">
                <header className="px-4 pt-4 pb-3 border-b border-slate-100 dark:border-white/5">
                    <div className="flex items-start justify-between gap-3">
                        <div>
                            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Requisitos do contrato</h2>
                            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                Marque os requisitos que <strong className="font-semibold text-slate-700 dark:text-slate-200">não foram cumpridos</strong> nesta visita.
                            </p>
                        </div>
                        {(saving || selectingId) && (
                            <span className="flex items-center gap-1 text-[11px] text-slate-400 shrink-0">
                                <span className="material-symbols-outlined text-sm animate-spin">progress_activity</span>
                                Salvando
                            </span>
                        )}
                    </div>
                    {showSearch && (
                        <div className="mt-3">
                            <SearchInput
                                placeholder="Buscar requisito..."
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                onClear={() => setSearchTerm('')}
                            />
                        </div>
                    )}
                </header>

                {filteredRequirements.length === 0 ? (
                    <div className="flex flex-col items-center gap-1 p-8 text-center text-slate-400 text-sm">
                        <span className="material-symbols-outlined text-3xl text-slate-300 dark:text-slate-600">search_off</span>
                        Nenhum requisito encontrado
                    </div>
                ) : (
                    <ul className="divide-y divide-slate-100 dark:divide-white/5">
                        {filteredRequirements.map((item) => {
                            const evalIndex = evaluations.findIndex(e => e.contractEvaluationId === item.contractEvaluationId);
                            const isBusy = selectingId === item.contractEvaluationId;
                            return (
                                <li
                                    key={item.contractEvaluationId}
                                    className={`transition-colors ${item.wasApplied ? 'bg-red-50/70 dark:bg-red-500/[0.07]' : ''}`}
                                >
                                    <button
                                        type="button"
                                        role="checkbox"
                                        aria-checked={item.wasApplied}
                                        disabled={!!selectingId}
                                        onClick={() => handleRowClick(item)}
                                        className={`w-full flex items-center gap-3 px-4 py-3.5 text-left transition-colors disabled:cursor-wait ${
                                            item.wasApplied ? '' : 'hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                                        }`}
                                    >
                                        <span className={`w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 transition-colors ${
                                            item.wasApplied
                                                ? 'bg-red-500 border-red-500'
                                                : 'border-slate-300 dark:border-slate-600'
                                        }`}>
                                            {isBusy ? (
                                                <span className="material-symbols-outlined text-white text-sm animate-spin">progress_activity</span>
                                            ) : item.wasApplied ? (
                                                <span className="material-symbols-outlined text-white text-sm">close</span>
                                            ) : null}
                                        </span>
                                        <span className="flex-1 min-w-0">
                                            <span className={`block text-sm font-semibold leading-snug ${
                                                item.wasApplied ? 'text-red-700 dark:text-red-400' : 'text-slate-900 dark:text-white'
                                            }`}>
                                                {item.requirementDescription}
                                            </span>
                                            {item.requirementCode && (
                                                <span className="block mt-0.5 text-[11px] text-slate-400 font-mono">#{item.requirementCode}</span>
                                            )}
                                        </span>
                                        <span className={`text-[11px] font-bold px-2 py-1 rounded-full shrink-0 whitespace-nowrap ${
                                            item.wasApplied
                                                ? 'bg-red-100 dark:bg-red-500/20 text-red-600 dark:text-red-400'
                                                : 'bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300'
                                        }`}>
                                            {pointsLabel(item.weight)}
                                        </span>
                                    </button>

                                    {item.wasApplied && (
                                        <div className="px-4 pb-4 pl-12">
                                            <Textarea
                                                placeholder="Descreva o problema observado (opcional)"
                                                value={item.notes}
                                                onChange={(e) => handleNotesChange(evalIndex, e.target.value)}
                                                rows={2}
                                            />
                                        </div>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                )}

                <footer className="flex items-center gap-2 px-4 py-3 border-t border-slate-100 dark:border-white/5 bg-slate-50 dark:bg-white/[0.02]">
                    <span className={`material-symbols-outlined text-lg ${selectedItems.length === 0 ? 'text-emerald-500' : 'text-red-500'}`}>
                        {selectedItems.length === 0 ? 'verified' : 'report'}
                    </span>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                        {selectedItems.length === 0
                            ? 'Nenhum requisito marcado: a visita cumpriu todos os requisitos.'
                            : `${selectedItems.length} ${selectedItems.length === 1 ? 'requisito não cumprido' : 'requisitos não cumpridos'} · ${pointsLabel(totalScore)}`}
                    </p>
                </footer>
            </section>

            {/* Modal de Confirmação de Exclusão */}
            <ConfirmDeleteModal
                isOpen={!!pendingDelete}
                onClose={() => setPendingDelete(null)}
                title="Desmarcar requisito"
                description={<>Desmarcar <strong>{pendingDelete?.requirementDescription}</strong>? Ele deixará de contar na pontuação da visita.</>}
                confirmText="DESMARCAR"
                isLoading={!!selectingId}
                onConfirm={() => {
                    if (pendingDelete) {
                        const evalIndex = evaluations.findIndex(e => e.contractEvaluationId === pendingDelete.contractEvaluationId);
                        if (evalIndex >= 0) handleToggleEvaluation(evalIndex);
                    }
                    setPendingDelete(null);
                }}
            />
        </div>
    );
};
