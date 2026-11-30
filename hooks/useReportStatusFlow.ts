import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import { dataService } from '../services/dataService';
import { isOnline } from '../services/offline/offlineConfig';
import { AssetTransitionError } from '../services/orders/assetTransitionError';
import { OVA_PROCESSING } from '../components/ordersVisits/ordersVisitsAssets/assetReport/assetReportShared';
import type { AssetReportAction } from '../utils/assetReportFlow';
import type { OrderVisitAssetView, OvaEditSession } from '../types';

export interface ReportStatusFlowParams {
    assetId: string;
    currentUserId: string;
    asset: OrderVisitAssetView | null;
    setAsset: React.Dispatch<React.SetStateAction<OrderVisitAssetView | null>>;
    /** Modo de edição da revisão/aprovação (fica no componente: define se a tela é somente leitura). */
    localEditMode: 'review' | 'approval' | null;
    setLocalEditMode: (mode: 'review' | 'approval' | null) => void;
    /** "Processando..." (compartilhado com remover/trocar ativo, que ficam no componente). */
    setIsUpdatingStatus: (value: boolean) => void;
    /** Regras (`checkReport`): mostra o aviso/modal e diz se pode seguir. */
    validateReport: (verb: 'reportar' | 'confirmar') => boolean;
    hasMaintenancePlan: boolean;
    maintenanceProgress: number;
    isMoved: boolean;
    initialCondition: string;
    finalCondition: string;
    /** Autosave: marca os textos e grava tudo que está pendente. */
    stage: (fields: Record<string, unknown>) => void;
    flushSave: () => Promise<unknown>;
    /** Alertas marcados que ainda não foram gravados (useReportAlerts). */
    completeSelectedAlerts: () => Promise<void>;
    /** Solta a reserva do relatório (modo offline). */
    releaseMyLock: () => Promise<unknown>;
    /** Depois de reportar/revisar/aprovar: próximo ativo da visita ou volta. */
    advanceAfterAction: () => void;
    onBack: () => void;
    /**
     * Fluxo novo de etapas (isAdminSuper): cada ação vai pela RPC de transição
     * (dataService.transitionOrderVisitAsset). Sem ele, os métodos antigos.
     */
    useNewFlow?: boolean;
    /** Recarrega o ativo da tela (usado quando outro usuário mudou a etapa). */
    onReloadAsset?: () => Promise<void>;
    /**
     * Fluxo novo: o servidor desfez as alterações da revisão (Cancelar, descartar
     * ou rejeitar com sessão aberta). Recarrega ativo, atividades, materiais,
     * alertas e checklist.
     */
    onEditUndone?: () => Promise<void> | void;
    /**
     * Fluxo novo: este ativo tem alterações na fila offline. Desfazer/descartar a
     * revisão espera a fila esvaziar (senão ela sobrescreveria a restauração).
     */
    hasUnsentChanges?: boolean;
}

/** Janela da sessão de edição: revisão em andamento do próprio usuário ou de outro. */
export type EditSessionPrompt =
    | { kind: 'resume'; session: OvaEditSession; mode: 'review' | 'approval' }
    | { kind: 'busy'; session: OvaEditSession };

const OFFLINE_MESSAGE = 'Sem conexão: esta ação precisa de internet.';

/** client_uuid da RPC de transição (idempotência do servidor). */
const newClientUuid = (): string => {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
        const r = Math.floor(Math.random() * 16);
        return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
    });
};

/**
 * Fluxo de status do relatório do ativo (OrderVisitAssetReport): reportar (com a
 * confirmação extra de plano incompleto), revisar/aprovar (com a confirmação de
 * ativo movido e a mudança otimista que se desfaz se a gravação falhar), reverter
 * para rascunho e rejeitar com motivo. As regras do que falta preencher estão em
 * utils/assetReportRules; aqui ficam o estado das janelas e as gravações.
 *
 * Fluxo novo (`useNewFlow`, só isAdminSuper): as ações passam pela RPC de
 * transição com a etapa esperada (`expectedFrom`); revisar/aprovar deixam de ser
 * otimistas. Sem conexão, reportar e voltar para rascunho seguem pelos métodos
 * antigos (vão para a fila offline); as demais ações exigem internet.
 */
export const useReportStatusFlow = ({
    assetId, currentUserId, asset, setAsset, localEditMode, setLocalEditMode, setIsUpdatingStatus,
    validateReport, hasMaintenancePlan, maintenanceProgress, isMoved, initialCondition, finalCondition,
    stage, flushSave, completeSelectedAlerts, releaseMyLock, advanceAfterAction, onBack,
    useNewFlow = false, onReloadAsset, onEditUndone, hasUnsentChanges = false,
}: ReportStatusFlowParams) => {
    const queryClient = useQueryClient();
    const [showRejectionModal, setShowRejectionModal] = useState(false);
    const [rejectionNotes, setRejectionNotes] = useState('');
    const [showReportConfirmModal, setShowReportConfirmModal] = useState(false);
    const [showApproveMovedModal, setShowApproveMovedModal] = useState(false);
    const [showIncompletePlanConfirmModal, setShowIncompletePlanConfirmModal] = useState(false);
    const [showReopenModal, setShowReopenModal] = useState(false);
    // Fluxo novo: sessão de edição da revisão/aprovação (cópia do relatório no servidor).
    const [editSession, setEditSession] = useState<OvaEditSession | null>(null);
    const [sessionPrompt, setSessionPrompt] = useState<EditSessionPrompt | null>(null);
    const [showCancelEditModal, setShowCancelEditModal] = useState(false);
    const [showExitEditModal, setShowExitEditModal] = useState(false);
    // Tentativa em curso de uma ação (mesmo relatório, ação e etapa): o client_uuid
    // é reaproveitado se o usuário tentar de novo depois de uma falha (ex.: resposta
    // perdida). Assim o servidor responde "Já processado" em vez de um conflito falso.
    const pendingAttemptRef = useRef<{ key: string; clientUuid: string } | null>(null);

    const processingId = Number(asset?.processingId || OVA_PROCESSING.DRAFT);
    /** Fluxo novo e com internet: a ação vai pela RPC. */
    const viaTransition = () => useNewFlow && isOnline();
    /** Fluxo novo sem internet, em ação que só funciona online: avisa e diz para parar. */
    const blockedOffline = () => {
        if (!useNewFlow || isOnline()) return false;
        toast.error(OFFLINE_MESSAGE);
        return true;
    };

    const transition = async (action: AssetReportAction, extra: { notes?: string; reasonId?: number; sessionId?: string } = {}) => {
        const key = `${assetId}:${action}:${processingId}`;
        if (pendingAttemptRef.current?.key !== key) pendingAttemptRef.current = { key, clientUuid: newClientUuid() };
        const { clientUuid } = pendingAttemptRef.current;
        const result = await dataService.transitionOrderVisitAsset({ ovaId: assetId, action, expectedFrom: processingId, clientUuid, ...extra });
        // Deu certo: a próxima ação é outra tentativa (uuid novo).
        pendingAttemptRef.current = null;
        void queryClient.invalidateQueries({ queryKey: ['ova-processing-logs', assetId] });
        return result;
    };

    /**
     * Erro do fluxo novo. Conflito/etapa desatualizada (outro usuário mexeu):
     * aviso + recarrega o ativo; devolve true. Demais: mensagem do servidor
     * (ou a genérica, se não veio da RPC).
     */
    const handleTransitionError = (error: unknown, fallback: string): boolean => {
        if (error instanceof AssetTransitionError) {
            if (error.code === 'conflict' || error.code === 'stale') {
                toast.warning(error.message);
                // Outro usuário mudou a etapa: o histórico também está velho.
                void queryClient.invalidateQueries({ queryKey: ['ova-processing-logs', assetId] });
                void onReloadAsset?.();
                return true;
            }
            toast.error(error.message);
            return false;
        }
        toast.error(fallback);
        return false;
    };

    const handleReportClick = () => {
        if (!validateReport('reportar')) return;
        if (hasMaintenancePlan && maintenanceProgress < 100) {
            setShowIncompletePlanConfirmModal(true);
            return;
        }
        setShowReportConfirmModal(true);
    };

    const handleConfirmReport = async () => {
        const useTransition = viaTransition();
        try {
            setIsUpdatingStatus(true);
            // Garante os textos e grava tudo que ainda estiver pendente
            stage({ before_comments: initialCondition, after_comments: finalCondition });
            try {
                await flushSave();
            } catch {
                return; // aviso já exibido; continua em rascunho
            }
            await completeSelectedAlerts();
            if (useTransition) await transition('report');
            else await dataService.reportedOrderVisitAsset(assetId, currentUserId);
            await releaseMyLock();
            setShowReportConfirmModal(false);
            toast.success('Relatório reportado com sucesso!');
            advanceAfterAction();
        } catch (error) {
            if (!useTransition) {
                toast.error('Erro ao reportar');
            } else if (handleTransitionError(error, 'Erro ao reportar')) {
                setShowReportConfirmModal(false);
            }
        } finally {
            setIsUpdatingStatus(false);
        }
    };

    /** Fluxo novo: grava pela RPC e só depois atualiza a tela (sem mudança otimista). */
    const confirmApprovalViaTransition = async () => {
        if (blockedOffline()) return;
        const targetStatus = localEditMode === 'review' ? OVA_PROCESSING.REVIEWED : OVA_PROCESSING.APPROVED;
        const label = targetStatus === OVA_PROCESSING.REVIEWED ? 'Revisado' : 'Aprovado';
        try {
            setIsUpdatingStatus(true);
            await transition(targetStatus === OVA_PROCESSING.REVIEWED ? 'review' : 'approve', { sessionId: editSession?.id });
            setEditSession(null);
            setAsset(prev => prev ? { ...prev, processingId: targetStatus, processingDescription: label } : prev);
            setLocalEditMode(null);
            setShowApproveMovedModal(false);
            toast.success(`Processamento alterado para ${label}`);
            advanceAfterAction();
        } catch (error) {
            console.error('Error confirming processing:', error);
            const reloaded = handleTransitionError(error, 'Erro ao confirmar processamento');
            // Etapa mudou ou a sessão não vale mais ('Abra a revisão novamente.'): sai do modo de edição.
            if (reloaded || (error instanceof AssetTransitionError && error.code === 'invalid')) {
                setEditSession(null);
                setLocalEditMode(null);
                setShowApproveMovedModal(false);
            }
        } finally {
            setIsUpdatingStatus(false);
        }
    };

    const handleConfirmApproval = async () => {
        if (useNewFlow) {
            await confirmApprovalViaTransition();
            return;
        }
        const targetStatus = localEditMode === 'review' ? OVA_PROCESSING.REVIEWED : OVA_PROCESSING.APPROVED;
        const previousAsset = asset;

        setAsset(prev => prev ? {
            ...prev,
            processingId: targetStatus,
            processingDescription: targetStatus === OVA_PROCESSING.REVIEWED ? 'Revisado' : 'Aprovado'
        } : prev);
        setLocalEditMode(null);
        setShowApproveMovedModal(false);
        toast.success(`Processamento alterado para ${targetStatus === OVA_PROCESSING.REVIEWED ? 'Revisado' : 'Aprovado'}`);

        try {
            setIsUpdatingStatus(true);
            await dataService.updateOrderVisitAssetProcessingStatus(assetId, targetStatus, currentUserId);
            // Revisado/aprovado: segue para o próximo ativo da visita (no último, volta para a lista)
            advanceAfterAction();
        } catch (error) {
            console.error('Error confirming processing:', error);
            toast.error('Erro ao confirmar processamento');
            setAsset(previousAsset);
        } finally {
            setIsUpdatingStatus(false);
        }
    };

    const handleConfirmEdit = async () => {
        // Fluxo novo sem internet: nada é gravado (nem o pendente da revisão).
        if (blockedOffline()) return;
        if (!validateReport('confirmar')) return;
        try {
            await flushSave();
        } catch {
            return;
        }
        if (localEditMode === 'approval' && isMoved) {
            setShowApproveMovedModal(true);
            return;
        }
        await handleConfirmApproval();
    };

    const handleRevertDraft = async () => {
        const useTransition = viaTransition();
        let reloaded = false;
        try {
            setIsUpdatingStatus(true);
            if (useTransition) await transition('revert_draft');
            else await dataService.updateOrderVisitAssetProcessingStatus(assetId, OVA_PROCESSING.DRAFT, currentUserId);
            toast.info('Relatório do ativo revertido para Rascunho');
        } catch (error) {
            console.error('Error reverting asset to draft:', error);
            if (!useTransition) toast.error('Erro ao retornar para rascunho');
            else reloaded = handleTransitionError(error, 'Erro ao retornar para rascunho');
        } finally {
            setIsUpdatingStatus(false);
            // Conflito: a tela recarregou o ativo; fica nela para o usuário ver a etapa nova.
            if (!reloaded) onBack();
        }
    };

    /** Fluxo novo: recebe o motivo escolhido (reasonId) e o texto; o antigo ignora os argumentos. */
    const handleConfirmRejection = async (reasonId?: number, notes?: string) => {
        if (!asset) return;
        if (blockedOffline()) return;
        const useTransition = useNewFlow;
        try {
            setIsUpdatingStatus(true);
            const finalNotes = useTransition && typeof notes === 'string' ? notes : rejectionNotes;
            // "Rejeitar" só aparece fora do modo de edição: não há pendente da revisão para gravar aqui.
            if (useTransition) {
                await transition('reject', { notes: finalNotes, reasonId });
            } else {
                await dataService.disapproveOrderVisitAsset(assetId, currentUserId, rejectionNotes);
            }
            setAsset({ ...asset, processingId: OVA_PROCESSING.REJECTED, processingDescription: 'Rejeitado', disapprovedNotes: finalNotes });
            setShowRejectionModal(false);
            setRejectionNotes('');
            toast.success('Relatório Rejeitado');
            // Fluxo novo: o servidor desfaz qualquer revisão aberta deste usuário no
            // relatório (ex.: "Sair e continuar depois") antes de rejeitar. Recarrega
            // ativo, atividades, materiais, alertas e checklist como depois de Cancelar.
            if (useTransition) {
                setEditSession(null);
                void queryClient.invalidateQueries({ queryKey: ['ova-processing-logs', assetId] });
                void onEditUndone?.();
            }
        } catch (error) {
            if (!useTransition) {
                toast.error('Erro ao rejeitar');
            } else if (handleTransitionError(error, 'Erro ao rejeitar')) {
                setShowRejectionModal(false);
            }
        } finally {
            setIsUpdatingStatus(false);
        }
    };

    /** Estornar aprovação (só fluxo novo): Aprovado → Reportado, desfazendo a movimentação. */
    const handleReopen = async () => {
        if (!useNewFlow) return;
        if (blockedOffline()) {
            setShowReopenModal(false);
            return;
        }
        try {
            setIsUpdatingStatus(true);
            await transition('reopen');
            setAsset(prev => prev ? { ...prev, processingId: OVA_PROCESSING.REPORTED, processingDescription: 'Reportado' } : prev);
            setShowReopenModal(false);
            toast.success('Aprovação estornada');
            // O servidor desfez a movimentação do ativo: recarrega para a tela não ficar com os campos velhos.
            void onReloadAsset?.();
        } catch (error) {
            console.error('Error reopening asset report:', error);
            if (handleTransitionError(error, 'Erro ao estornar a aprovação')) setShowReopenModal(false);
        } finally {
            setIsUpdatingStatus(false);
        }
    };

    // ── Sessão de edição (fluxo novo) ────────────────────────────────────────

    /** Revisar/Aprovar: no fluxo novo abre a sessão no servidor antes de liberar a edição. */
    const handleStartEdit = async (mode: 'review' | 'approval') => {
        if (!useNewFlow) {
            setLocalEditMode(mode);
            return;
        }
        if (blockedOffline()) return;
        try {
            setIsUpdatingStatus(true);
            const result = await dataService.beginOrderVisitAssetEdit(assetId, mode);
            if (result.status === 'started') {
                setSessionPrompt(null);
                setEditSession(result.session);
                setLocalEditMode(mode);
            } else if (result.status === 'resume') {
                setSessionPrompt({ kind: 'resume', session: result.session, mode });
            } else {
                setSessionPrompt({ kind: 'busy', session: result.session });
            }
        } catch (error) {
            console.error('Error starting asset report edit:', error);
            handleTransitionError(error, 'Erro ao abrir a revisão');
        } finally {
            setIsUpdatingStatus(false);
        }
    };

    /**
     * Pede ao servidor para desfazer a sessão. true = desfez (ou não há mais o que
     * desfazer: sessão encerrada/etapa mudou); false = erro técnico, nada mudou.
     */
    const undoSession = async (sessionId: string, successMessage: string): Promise<boolean> => {
        // Os botões ficam desabilitados com a fila pendente; isto é só a garantia.
        if (hasUnsentChanges) return false;
        try {
            setIsUpdatingStatus(true);
            // orphanPhotos (fotos da revisão que ficaram sem uso): o plano de limpeza
            // do R2 vai consumir; por enquanto o script de limpeza recolhe.
            await dataService.cancelOrderVisitAssetEdit(assetId, sessionId);
            setEditSession(null);
            setLocalEditMode(null);
            toast.success(successMessage);
            void queryClient.invalidateQueries({ queryKey: ['ova-processing-logs', assetId] });
            await onEditUndone?.();
            return true;
        } catch (error) {
            console.error('Error cancelling asset report edit:', error);
            if (error instanceof AssetTransitionError && error.code !== undefined) {
                // stale/encerrada/sem permissão: a sessão não vale mais neste aparelho.
                setEditSession(null);
                setLocalEditMode(null);
                if (!handleTransitionError(error, 'Erro ao desfazer as alterações')) void onReloadAsset?.();
                return true;
            }
            handleTransitionError(error, 'Erro ao desfazer as alterações');
            return false;
        } finally {
            setIsUpdatingStatus(false);
        }
    };

    /** "Cancelar" no modo de edição. Fluxo antigo: só sai do modo. */
    const handleCancelEdit = () => {
        if (!useNewFlow || !editSession) {
            setLocalEditMode(null);
            return;
        }
        if (blockedOffline()) return;
        setShowCancelEditModal(true);
    };

    /** Confirmação "Desfazer todas as alterações feitas nesta revisão?". */
    const handleConfirmCancelEdit = async () => {
        setShowCancelEditModal(false);
        if (!editSession) return;
        if (blockedOffline()) return;
        try {
            await flushSave();
        } catch {
            return; // aviso já exibido; sem gravar o pendente, ele sobrescreveria a restauração depois
        }
        await undoSession(editSession.id, 'Alterações da revisão desfeitas');
    };

    /** Revisão em andamento do próprio usuário: continuar de onde parou. */
    const handleResumeContinue = () => {
        if (sessionPrompt?.kind !== 'resume') return;
        setEditSession(sessionPrompt.session);
        // O modo é o da sessão que já estava aberta (não o do botão clicado agora).
        setLocalEditMode(sessionPrompt.session.mode);
        setSessionPrompt(null);
    };

    /** Revisão em andamento do próprio usuário: descarta e abre uma nova. */
    const handleResumeDiscard = async () => {
        if (sessionPrompt?.kind !== 'resume' || hasUnsentChanges) return;
        if (blockedOffline()) return;
        const { session, mode } = sessionPrompt;
        setSessionPrompt(null);
        if (await undoSession(session.id, 'Alterações da revisão anterior desfeitas')) await handleStartEdit(mode);
    };

    /** Gestor do contrato/isAdminSuper: descarta a revisão aberta por outro usuário. */
    const handleDiscardBusy = async () => {
        if (sessionPrompt?.kind !== 'busy') return;
        if (blockedOffline()) return;
        if (await undoSession(sessionPrompt.session.id, 'Revisão descartada')) setSessionPrompt(null);
    };

    /** "Sair e continuar depois": a sessão fica aberta no servidor. */
    const handleExitKeepSession = () => {
        setShowExitEditModal(false);
        onBack();
    };
    /** "Descartar alterações" ao sair. */
    const handleExitDiscard = async () => {
        if (hasUnsentChanges) return;
        setShowExitEditModal(false);
        if (!editSession) {
            onBack();
            return;
        }
        if (blockedOffline()) return;
        try {
            await flushSave();
        } catch {
            return;
        }
        if (await undoSession(editSession.id, 'Alterações da revisão desfeitas')) onBack();
    };

    return {
        editSession, sessionPrompt, setSessionPrompt,
        showCancelEditModal, setShowCancelEditModal, showExitEditModal, setShowExitEditModal,
        handleStartEdit, handleCancelEdit, handleConfirmCancelEdit,
        handleResumeContinue, handleResumeDiscard, handleDiscardBusy,
        handleExitKeepSession, handleExitDiscard,
        showRejectionModal, setShowRejectionModal, rejectionNotes, setRejectionNotes,
        showReportConfirmModal, setShowReportConfirmModal,
        showApproveMovedModal, setShowApproveMovedModal,
        showIncompletePlanConfirmModal, setShowIncompletePlanConfirmModal,
        showReopenModal, setShowReopenModal,
        handleReportClick, handleConfirmReport, handleConfirmApproval, handleConfirmEdit,
        handleRevertDraft, handleConfirmRejection, handleReopen,
    };
};
