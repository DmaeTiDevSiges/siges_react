/**
 * Programação Diária de Atendimento (Gestão > aba Programação).
 *
 * Kanban por contrato + dia:
 *   • faixa "OS's ABERTAS" (rolagem horizontal): OSs abertas do contrato ainda não priorizadas;
 *     arrastar uma delas para PRIORITÁRIAS a coloca na fila (e pode voltar);
 *   • faixa "OS's PRIORIDADE DE ATENDIMENTO" (rolagem horizontal): as OSs escolhidas, reordenáveis
 *     da esquerda (mais prioritária) para a direita — prioridade registrada por dia (dia sem
 *     registro parte da última prioridade registrada);
 *     arrastar uma OS Em Avaliação para uma equipe AUTORIZA a OS para ela (qualquer equipe);
 *     OS com equipe já definida só entra na coluna da própria equipe;
 *   • colunas = equipes do prestador do contrato que têm líder; a ordem dos cards é a
 *     sequência de execução do dia (salva automaticamente ~1s após cada movimento);
 *   • colunas começam limpas no dia (só as OSs inseridas); na coluna a OS só é reordenada;
 *   • dias passados são somente leitura (mostram o que foi programado).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
    DndContext,
    DragOverlay,
    KeyboardSensor,
    MouseSensor,
    TouchSensor,
    closestCorners,
    pointerWithin,
    useDndContext,
    useDroppable,
    useSensor,
    useSensors,
    type CollisionDetection,
    type DragEndEvent,
    type DragStartEvent,
} from '@dnd-kit/core';
import { SortableContext, arrayMove, horizontalListSortingStrategy, sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { toast } from 'sonner';
import type { Contract, Order, User } from '../../types';
import { dataService } from '../../services/dataService';
import type { DailyScheduleBoard, DailyScheduleItemInput, DailyScheduleMoveLog, DailyScheduleOrder, DailyScheduleTeam, DailyScheduleTeamMember } from '../../services/orders/dailyScheduleService';
import { sortTeamsByScheduledLoad } from '../../services/orders/dailyScheduleTeamOrder';
import { DAILY_SCHEDULE_STATUS, ORDER_STATUS_CONFLICT, ownScheduleColumnId } from '../../services/orders/dailyScheduleService';
import { usePermissions } from '../../contexts/PermissionsContext';
import { useDraggableScroll } from '../../hooks/useDraggableScroll';
import { formatDateInBrazil, getBrazilDateInputValue } from '../../utils/formatters';
import { FilterSelect } from '../../components/ui/FilterSelect';
import { TreeFilterSelect } from '../../components/ui/TreeFilterSelect';
import { FilterSelectionContent } from '../../components/ui/FilterSelectionContent';
import { Modal } from '../../components/ui/Modal';
import { Calendar } from '../../components/ui/Calendar';
import { Loading } from '../../components/ui/Loading';
import { DailySchedulePDFButton } from '../../components/reports/DailySchedulePDFButton';
import type { DailyScheduleReportOrder, DailyScheduleReportPriority, DailyScheduleReportTeam } from '../../components/reports/DailyScheduleDocument';
import { OPEN_ID_PREFIX, PRIORITY_ID_PREFIX, PriorityOrderCard, ScheduleOrderCardView, canChangeTeam, canReturnFromTeam, isScheduleLocked, scheduleTeamRule } from '../../components/orderRequests/dailySchedule/ScheduleOrderCard';
import { MEMBER_ID_PREFIX, ScheduleMemberChip, ScheduleTeamColumn } from '../../components/orderRequests/dailySchedule/ScheduleTeamColumn';
import { moveTeamMember } from '../../services/orders/dailyScheduleMembers';
import { ScheduleAuthorizeModal } from '../../components/orderRequests/dailySchedule/ScheduleAuthorizeModal';
import { ScheduleOrderActionsModal, type ScheduleActionTarget } from '../../components/orderRequests/dailySchedule/ScheduleOrderActionsModal';
import { ScheduleMemberTeamModal, type ScheduleMemberTarget } from '../../components/orderRequests/dailySchedule/ScheduleMemberTeamModal';
import { ScheduleUnavailableModal } from '../../components/orderRequests/dailySchedule/ScheduleUnavailableModal';
import { ScheduleWhatsAppModal } from '../../components/orderRequests/dailySchedule/ScheduleWhatsAppModal';
import { FaWhatsapp } from 'react-icons/fa';
import { ScheduleAvailabilityCalendarModal } from '../../components/orderRequests/dailySchedule/ScheduleAvailabilityCalendarModal';
import { buildDailyScheduleMessage } from '../../services/orders/dailyScheduleMessage';
import { useDailyScheduleAvailability } from '../../hooks/useDailyScheduleAvailability';
import { availabilityOf, type ShiftType } from '../../services/orders/dailyScheduleAvailability';
import { useShiftThenRun } from '../../hooks/useShiftThenRun';
import { isShiftRuleRejection, removesLastShiftWithOrders } from '../../services/orders/dailyScheduleShiftRule';
import { useJobDirectory } from '../../hooks/useJobDirectory';
import { jobOfUser, nameWithCode } from '../../utils/companyJobs';
import { contractFilterOptions } from '../../utils/contractFilterOption';
import { SearchInput } from '../../components/ui/SearchInput';
import { useUiVersion } from '../../contexts/UiVersionContext';
import { ToolbarButton } from '../../components/ui/ToolbarButton';
import { TOOLBAR_FOCUS, TOOLBAR_PILL } from '../../components/ui/toolbarStyles';

const PRIORITY = 'priority';
const OPEN = 'open';
type StripKind = typeof OPEN | typeof PRIORITY;

interface StripFilter {
    unit: string[];
    tag: string[];
    search: string;
}
const EMPTY_STRIP_FILTER: StripFilter = { unit: [], tag: [], search: '' };
const EMPTY_STRIP_FILTERS: Record<StripKind, StripFilter> = { open: EMPTY_STRIP_FILTER, priority: EMPTY_STRIP_FILTER };

const filterStrip = (list: DailyScheduleOrder[], f: StripFilter) => {
    const term = f.search.trim().toLowerCase();
    return list.filter(o =>
        (f.unit.length === 0 || (o.unitId && f.unit.includes(o.unitId))) &&
        (f.tag.length === 0 || (o.assetTagId && f.tag.includes(o.assetTagId))) &&
        (!term || [o.orderMask, o.unitDescription, o.assetTagDescription, o.assetTagSubDescription, o.requestedServices]
            .some(v => String(v || '').toLowerCase().includes(term))));
};

const byRequestedAt = (a: DailyScheduleOrder, b: DailyScheduleOrder) =>
    String(a.requestedAt || '').localeCompare(String(b.requestedAt || ''));
/** Equipe responsável e líder gravados na OS ao ir para a coluna da equipe (espelha v_orders). */
const teamFields = (team: DailyScheduleTeam): Partial<DailyScheduleOrder> => ({
    teamId: team.teamId,
    teamLeaderId: team.leaderId,
    teamCode: team.code,
    teamDescription: team.name,
    teamLeaderName: team.leaderName,
});

const CONTRACT_STORAGE_KEY = 'dailySchedule_contractId';
/** Dia de atendimento escolhido: ao sair e voltar para a tela, continua o mesmo. */
const STRIPS_COLLAPSED_KEY = 'siges-daily-schedule-strips-collapsed';
const DATE_STORAGE_KEY = 'dailySchedule_date';
const SAVE_DELAY_MS = 1000;
const ROUTE_KEY = 'orders_daily_schedule';

type SaveState = 'idle' | 'pending' | 'saving' | 'saved' | 'error';

interface PendingSave {
    contractId: string;
    date: string;
    items: DailyScheduleItemInput[];
    timer: ReturnType<typeof setTimeout>;
}

interface PendingPrioritySave {
    contractId: string;
    date: string;
    orderIds: string[];
    timer: ReturnType<typeof setTimeout>;
}

interface PendingAuthorization {
    order: DailyScheduleOrder;
    team: DailyScheduleTeam;
    index: number;
}

const shiftDate = (date: string, days: number) => {
    const [y, m, d] = date.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};

const readStorage = (key: string) => {
    try { return localStorage.getItem(key) || ''; } catch { return ''; }
};
const writeStorage = (key: string, value: string) => {
    try { localStorage.setItem(key, value); } catch { /* sem storage: ignora */ }
};

/** Filtros salvos por contrato (só neste navegador): EQ.RESPONSAVEL e unidade/setor de cada faixa. */
const FILTERS_STORAGE_PREFIX = 'dailySchedule_filters_';
interface SavedFilters { team: string[]; strips: Record<StripKind, StripFilter> }
const EMPTY_SAVED_FILTERS: SavedFilters = { team: [], strips: EMPTY_STRIP_FILTERS };
const toIds = (value: unknown): string[] =>
    Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
const loadFilters = (contractId: string): SavedFilters => {
    if (!contractId) return EMPTY_SAVED_FILTERS;
    try {
        const raw = JSON.parse(readStorage(FILTERS_STORAGE_PREFIX + contractId) || 'null');
        if (!raw || typeof raw !== 'object') return EMPTY_SAVED_FILTERS;
        const strip = (k: StripKind): StripFilter => ({ unit: toIds(raw.strips?.[k]?.unit), tag: toIds(raw.strips?.[k]?.tag), search: '' });
        return { team: toIds(raw.team), strips: { open: strip(OPEN), priority: strip(PRIORITY) } };
    } catch {
        return EMPTY_SAVED_FILTERS;
    }
};
const saveFilters = (contractId: string, filters: SavedFilters) => {
    if (!contractId) return;
    // A busca por texto não é salva: é pontual e esconderia OSs na próxima visita.
    const strip = (f: StripFilter) => ({ unit: f.unit, tag: f.tag });
    writeStorage(FILTERS_STORAGE_PREFIX + contractId, JSON.stringify({
        team: filters.team,
        strips: { open: strip(filters.strips.open), priority: strip(filters.strips.priority) },
    }));
};

const contractLabel = (c: Contract) => [c.code, c.description].filter(Boolean).join(' · ') || `Contrato ${c.id}`;

const errorMessage = (err: any) => err?.message || 'Erro inesperado';

/** Itens a gravar: todas as colunas (líderes), na ordem exibida, com a equipe de cada uma. */
const toItems = (board: DailyScheduleBoard): DailyScheduleItemInput[] =>
    board.teams.flatMap(team => (board.columns[team.id] || []).map(order => ({ orderId: order.id, teamId: team.teamId })));

const isContainerId = (id: string | number) => String(id) === PRIORITY || String(id) === OPEN || String(id).startsWith('team:');

const stripPrefix = (id: string) => {
    if (id.startsWith(PRIORITY_ID_PREFIX)) return id.slice(PRIORITY_ID_PREFIX.length);
    if (id.startsWith(OPEN_ID_PREFIX)) return id.slice(OPEN_ID_PREFIX.length);
    return id;
};

const uniqueOptions = (pairs: Array<[string | undefined, string | undefined]>) => {
    const map = new Map<string, string>();
    pairs.forEach(([value, label]) => { if (value && !map.has(value)) map.set(value, label || value); });
    return [...map.entries()].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
};

/** Prioriza o card sob o ponteiro (define a posição); a coluna/faixa só vale quando não há card. */
const collisionDetection: CollisionDetection = (args) => {
    // Membro: só vale a coluna sob o ponteiro (soltar no vazio não move ninguém).
    if (String(args.active.id).startsWith(MEMBER_ID_PREFIX) && args.pointerCoordinates) return pointerWithin(args);
    const hits = pointerWithin(args);
    if (hits.length > 0) {
        const cards = hits.filter(h => !isContainerId(h.id));
        return cards.length > 0 ? cards : hits;
    }
    return closestCorners(args);
};

/**
 * Rolagem horizontal com o mouse: clicar e puxar em qualquer lugar (menos na alça ⠿ e em
 * campos de texto) rola o contêiner. `wheel`: a roda do mouse também rola para os lados
 * (até a ponta; depois a página volta a rolar). No toque, a rolagem nativa já funciona.
 */
const useHorizontalScroll = (wheel: boolean) => {
    const drag = useDraggableScroll();
    const { ref } = drag;
    useEffect(() => {
        const el = ref.current;
        if (!el || !wheel) return;
        const onWheel = (e: WheelEvent) => {
            if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
            const max = el.scrollWidth - el.clientWidth;
            if (max <= 0) return;
            const next = Math.max(0, Math.min(max, el.scrollLeft + e.deltaY));
            if (next === el.scrollLeft) return;
            el.scrollLeft = next;
            e.preventDefault();
        };
        el.addEventListener('wheel', onWheel, { passive: false });
        return () => el.removeEventListener('wheel', onWheel);
    }, [ref, wheel]);
    return {
        ref,
        onMouseDown: (e: React.MouseEvent) => {
            // Só a alça fica de fora (ela arrasta a OS). Em botões, um clique sem mover
            // continua sendo clique (a rolagem só começa após ~5px).
            if ((e.target as HTMLElement).closest('[data-drag-handle], input, select, textarea')) return;
            drag.onMouseDown(e);
        },
        onClickCapture: drag.onClickCapture,
    };
};

/**
 * Faixas OS's ABERTAS / PRIORIDADE DE ATENDIMENTO: a SEÇÃO inteira (título, filtros e
 * cards) é área de soltar — antes só a fileira de cards, e soltar no título caía no alvo
 * "mais próximo" (outra faixa) sem fazer nada. Destaca ao passar por cima: azul quando
 * aceita (vindo da outra faixa), vermelho quando recusa (vindo de uma equipe).
 */
const PriorityStrip: React.FC<{
    containerId: StripKind;
    className: string;
    header: React.ReactNode;
    accepting: boolean;
    refusing: boolean;
    itemIds: string[];
    /** Recolhida: só o cabeçalho (a seção continua sendo área de soltar). */
    collapsed?: boolean;
    children: React.ReactNode;
}> = ({ containerId, className, header, accepting, refusing, itemIds, collapsed = false, children }) => {
    const { setNodeRef } = useDroppable({ id: containerId, data: { container: containerId } });
    const { over } = useDndContext();
    const scroll = useHorizontalScroll(true);
    // Sobre a faixa ou sobre um card dela (os cards têm prioridade na colisão).
    const hovering = !!over && (String(over.id) === containerId || (over.data.current as any)?.container === containerId);
    const highlight = hovering && refusing
        ? 'ring-2 ring-rose-400 bg-rose-500/5'
        : hovering && accepting
            ? 'ring-2 ring-primary ring-offset-2 ring-offset-white dark:ring-offset-slate-900 bg-primary/5'
            : accepting
                ? 'outline-dashed outline-2 outline-offset-2 outline-primary/50'
                : '';
    return (
        <section ref={setNodeRef} className={`${className} transition-all ${highlight}`}>
            {header}
            <div
                hidden={collapsed}
                ref={scroll.ref}
                onMouseDown={scroll.onMouseDown}
                onClickCapture={scroll.onClickCapture}
                className="flex gap-3 overflow-x-auto py-2 px-1 -mx-1 min-h-[120px] rounded-2xl cursor-grab active:cursor-grabbing"
            >
                <SortableContext items={itemIds} strategy={horizontalListSortingStrategy}>
                    {children}
                </SortableContext>
            </div>
        </section>
    );
};

interface OrdersDailyScheduleScreenProps {
    currentUser: User;
    onSelectOrder?: (order: Order) => void;
}

export const OrdersDailyScheduleScreen: React.FC<OrdersDailyScheduleScreenProps> = ({ currentUser, onSelectOrder }) => {
    const { canCreate } = usePermissions();
    const jobDirectory = useJobDirectory();
    /** Rolagem das colunas das equipes com o mouse (a roda continua rolando a página). */
    const teamsScroll = useHorizontalScroll(false);
    const today = getBrazilDateInputValue();

    const { isV2 } = useUiVersion();
    const [contracts, setContracts] = useState<Contract[]>([]);
    const [contractsLoading, setContractsLoading] = useState(true);
    const [contractId, setContractId] = useState<string>(() => readStorage(CONTRACT_STORAGE_KEY));
    const [date, setDate] = useState<string>(() => {
        const saved = readStorage(DATE_STORAGE_KEY);
        return /^\d{4}-\d{2}-\d{2}$/.test(saved) ? saved : today;
    });
    const [calendarOpen, setCalendarOpen] = useState(false);
    const [contractModalOpen, setContractModalOpen] = useState(false);
    const [whatsAppOpen, setWhatsAppOpen] = useState(false);
    /** Calendário "Disponibilidade das Equipes" (calendarOpen é o seletor de dia). */
    const [availabilityOpen, setAvailabilityOpen] = useState(false);
    /** Filtro EQ.RESPONSAVEL: vazio = todas as equipes. Salvo por contrato. */
    const [teamFilter, setTeamFilter] = useState<string[]>(() => loadFilters(contractId).team);
    /** Filtros das faixas ABERTAS / PRIORIDADE: vazio = todos. Unidade/setor salvos por contrato. */
    const [stripFilters, setStripFilters] = useState<Record<StripKind, StripFilter>>(() => loadFilters(contractId).strips);
    // Faixas recolhidas (lembra a escolha): dá altura às equipes do dia, que ficam abaixo.
    const [collapsedStrips, setCollapsedStrips] = useState<Record<StripKind, boolean>>(() => {
        try {
            const saved = JSON.parse(readStorage(STRIPS_COLLAPSED_KEY) || '{}');
            return { [OPEN]: saved?.[OPEN] === true, [PRIORITY]: saved?.[PRIORITY] === true } as Record<StripKind, boolean>;
        } catch {
            return { [OPEN]: false, [PRIORITY]: false } as Record<StripKind, boolean>;
        }
    });
    const toggleStrip = (strip: StripKind) => setCollapsedStrips(prev => {
        const next = { ...prev, [strip]: !prev[strip] };
        writeStorage(STRIPS_COLLAPSED_KEY, JSON.stringify(next));
        return next;
    });
    useEffect(() => {
        saveFilters(contractId, { team: teamFilter, strips: stripFilters });
    }, [contractId, teamFilter, stripFilters]);
    const [stripFilterModal, setStripFilterModal] = useState<{ strip: StripKind; field: 'unit' | 'tag' } | null>(null);
    const patchStripFilter = (strip: StripKind, patch: Partial<StripFilter>) =>
        setStripFilters(current => ({ ...current, [strip]: { ...current[strip], ...patch } }));

    const [board, setBoard] = useState<DailyScheduleBoard | null>(null);
    const [loading, setLoading] = useState(false);
    /** Giro do botão de atualizar: dura o carregamento, no mínimo ~0,7 s (visível mesmo se for rápido). */
    const [refreshing, setRefreshing] = useState(false);
    const [saveState, setSaveState] = useState<SaveState>('idle');

    const [active, setActive] = useState<{ order: DailyScheduleOrder; container: string } | null>(null);
    const [pendingAuth, setPendingAuth] = useState<PendingAuthorization | null>(null);
    const [authSaving, setAuthSaving] = useState(false);
    /** Movimento aguardando confirmação: a equipe de destino está sem turno no dia. */
    const [pendingUnavailable, setPendingUnavailable] = useState<(PendingAuthorization & { from: string; to: string }) | null>(null);
    const [actionTarget, setActionTarget] = useState<ScheduleActionTarget | null>(null);
    /** Membro clicado: escolha da nova equipe. */
    const [memberTarget, setMemberTarget] = useState<ScheduleMemberTarget | null>(null);
    /** Membro sendo arrastado entre equipes. */
    const [activeMember, setActiveMember] = useState<{ member: DailyScheduleTeamMember; fromTeamId: string } | null>(null);

    const pendingSaveRef = useRef<PendingSave | null>(null);
    const pendingPriorityRef = useRef<PendingPrioritySave | null>(null);
    const mountedRef = useRef(true);
    const loadSeqRef = useRef(0);

    const contract = useMemo(() => contracts.find(c => c.id === contractId), [contracts, contractId]);
    const isPast = date < today;
    const { availability, toggleShift, isSavingShift, refetch: refetchAvailability } = useDailyScheduleAvailability(contract?.providerDepartmentId, date);
    const isUnavailable = (teamId: string) => availabilityOf(availability, teamId).status === 'unavailable';
    /** Clique em TN/TE no card: equipe com OS no dia não fica sem turno. */
    const toggleCardShift = (teamId: string, shift: ShiftType, active: boolean) => {
        if (board && removesLastShiftWithOrders({ teamId, shift, active, availability, teams: board.teams, columns: board.columns })) {
            toast.error('Equipe com OS programada neste dia não pode ficar sem turno.');
            return;
        }
        void toggleShift(teamId, shift, active);
    };
    const shiftThenRun = useShiftThenRun(toggleShift, `${contractId}:${date}`);
    // Versões atuais, para rodar depois que o turno gravar.
    const requestMoveRef = useRef<(order: DailyScheduleOrder, from: string, to: string, index: number, confirmed?: boolean) => void>(() => {});
    const confirmAuthorizationRef = useRef<(planId?: string) => Promise<void>>(async () => {});
    // Outro dia ou contrato: o aviso aberto fecha sem mover a OS.
    useEffect(() => { setPendingUnavailable(null); }, [contractId, date]);
    /** canCreate('orders_daily_schedule'): ordenar prioridades, mover para equipes, reordenar e trocar de equipe. */
    const hasCreatePermission = canCreate(ROUTE_KEY);
    const readOnly = isPast || !hasCreatePermission;
    const canSaveSequence = !readOnly && !!board?.supported;
    const canEditPriorities = hasCreatePermission && !isPast;
    const canSavePriorities = canEditPriorities && !!board?.supported;

    // ── Contratos ─────────────────────────────────────────────────────────────
    useEffect(() => {
        let cancelled = false;
        (async () => {
            setContractsLoading(true);
            try {
                const list = currentUser?.isAdminSuper
                    ? await dataService.getContracts()
                    : await dataService.getManagedContracts(String(currentUser.id));
                const visible = (list || [])
                    .filter(c => !c.isDeleted && c.isAvailable !== false)
                    .sort((a, b) => String(a.code || a.description || '').localeCompare(String(b.code || b.description || '')));
                if (cancelled) return;
                setContracts(visible);
                setContractId(prev => {
                    if (prev && visible.some(c => c.id === prev)) return prev;
                    return visible.length === 1 ? visible[0].id : '';
                });
            } catch (err) {
                console.error('Erro ao carregar contratos da programação diária:', err);
                if (!cancelled) toast.error('Erro ao carregar contratos');
            } finally {
                if (!cancelled) setContractsLoading(false);
            }
        })();
        return () => { cancelled = true; };
    }, [currentUser?.id, currentUser?.isAdminSuper]);

    // ── Gravação automática ───────────────────────────────────────────────────
    /** Recusa por falta de turno: o quadro volta ao que está no banco. */
    const reloadAfterRejectionRef = useRef<() => void>(() => {});
    const runSave = useCallback(async (save: Omit<PendingSave, 'timer'>) => {
        if (mountedRef.current) setSaveState('saving');
        try {
            await dataService.saveDailySchedule(save.contractId, save.date, save.items);
            if (mountedRef.current && !pendingSaveRef.current && !pendingPriorityRef.current) setSaveState('saved');
        } catch (err) {
            console.error('Erro ao salvar programação diária:', err);
            if (mountedRef.current) {
                setSaveState('error');
                toast.error(`Sequência não salva: ${errorMessage(err)}`);
                // Sem recarregar, o item recusado faria toda gravação seguinte do dia falhar.
                if (isShiftRuleRejection(err)) reloadAfterRejectionRef.current();
            }
        }
    }, []);

    const runPrioritySave = useCallback(async (save: Omit<PendingPrioritySave, 'timer'>) => {
        if (mountedRef.current) setSaveState('saving');
        try {
            await dataService.saveOrderPriorities(save.contractId, save.date, save.orderIds);
            if (mountedRef.current && !pendingSaveRef.current && !pendingPriorityRef.current) setSaveState('saved');
        } catch (err) {
            console.error('Erro ao salvar prioridades:', err);
            if (mountedRef.current) {
                setSaveState('error');
                toast.error(`Prioridades não salvas: ${errorMessage(err)}`);
            }
        }
    }, []);

    const flushSave = useCallback(() => {
        const pending = pendingSaveRef.current;
        if (pending) {
            clearTimeout(pending.timer);
            pendingSaveRef.current = null;
            void runSave(pending);
        }
        const pendingPriority = pendingPriorityRef.current;
        if (pendingPriority) {
            clearTimeout(pendingPriority.timer);
            pendingPriorityRef.current = null;
            void runPrioritySave(pendingPriority);
        }
    }, [runSave, runPrioritySave]);

    const schedulePrioritySave = useCallback((priorities: DailyScheduleOrder[]) => {
        if (!canSavePriorities || !contractId) return;
        if (pendingPriorityRef.current) clearTimeout(pendingPriorityRef.current.timer);
        const save = { contractId, date, orderIds: priorities.map(o => o.id) };
        pendingPriorityRef.current = {
            ...save,
            timer: setTimeout(() => {
                pendingPriorityRef.current = null;
                void runPrioritySave(save);
            }, SAVE_DELAY_MS),
        };
        setSaveState('pending');
    }, [canSavePriorities, contractId, date, runPrioritySave]);

    const scheduleSave = useCallback((next: DailyScheduleBoard) => {
        if (!canSaveSequence || !contractId) return;
        // Prioridade ainda herdada: registra junto, para o histórico do dia ter as duas.
        if (next.prioritiesInheritedFrom) {
            schedulePrioritySave(next.priorities);
            setBoard(current => (current ? { ...current, prioritiesInheritedFrom: undefined } : current));
        }
        if (pendingSaveRef.current) clearTimeout(pendingSaveRef.current.timer);
        const save = { contractId, date, items: toItems(next) };
        pendingSaveRef.current = {
            ...save,
            timer: setTimeout(() => {
                pendingSaveRef.current = null;
                void runSave(save);
            }, SAVE_DELAY_MS),
        };
        setSaveState('pending');
    }, [canSaveSequence, contractId, date, runSave, schedulePrioritySave]);

    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
            flushSave();
        };
    }, [flushSave]);

    // ── Carga do quadro ───────────────────────────────────────────────────────
    /** `fresh`: busca tudo de novo, inclusive as equipes (botão atualizar). */
    const loadBoard = useCallback(async (fresh?: boolean) => {
        if (!contract) { setBoard(null); return; }
        if (!contract.providerDepartmentId) {
            setBoard(null);
            return;
        }
        const seq = ++loadSeqRef.current;
        setLoading(true);
        try {
            const data = await dataService.getDailyScheduleBoard({
                contractId: contract.id,
                providerDepartmentId: contract.providerDepartmentId,
                date,
                readOnly: date < getBrazilDateInputValue(),
                fresh,
            });
            if (seq === loadSeqRef.current) {
                setBoard(data);
                setSaveState('idle');
            }
        } catch (err) {
            console.error('Erro ao carregar programação diária:', err);
            if (seq === loadSeqRef.current) {
                setBoard(null);
                toast.error(`Erro ao carregar a programação: ${errorMessage(err)}`);
            }
        } finally {
            if (seq === loadSeqRef.current) setLoading(false);
        }
    }, [contract, date]);

    useEffect(() => { void loadBoard(); }, [loadBoard]);
    reloadAfterRejectionRef.current = () => {
        // Uma gravação na fila levaria o mesmo item recusado.
        if (pendingSaveRef.current) {
            clearTimeout(pendingSaveRef.current.timer);
            pendingSaveRef.current = null;
        }
        refetchAvailability();
        void loadBoard();
    };

    // Hoje com prioridade herdada: registra já como a do dia (histórico completo mesmo sem mexer).
    useEffect(() => {
        if (!board?.prioritiesInheritedFrom || date !== today || !canSavePriorities) return;
        schedulePrioritySave(board.priorities);
        setBoard(current => (current ? { ...current, prioritiesInheritedFrom: undefined } : current));
    }, [board?.prioritiesInheritedFrom, board?.priorities, date, today, canSavePriorities, schedulePrioritySave]);

    const changeDate = (next: string) => {
        flushSave();
        setDate(next);
        writeStorage(DATE_STORAGE_KEY, next);
        setCalendarOpen(false);
    };

    const changeContract = (next: string) => {
        flushSave();
        if (next !== contractId) {
            // Cada contrato volta com os filtros que tinha.
            const saved = loadFilters(next);
            setTeamFilter(saved.team);
            setStripFilters(saved.strips);
        }
        setContractId(next);
        writeStorage(CONTRACT_STORAGE_KEY, next);
    };

    // ── Operações do quadro ───────────────────────────────────────────────────
    /** scheduleTeamRule traduzida para coluna: equipe definida → só a coluna do líder da OS. */
    const columnRule = (order: DailyScheduleOrder): 'any' | string | null => {
        const rule = scheduleTeamRule(order);
        if (rule == null || rule === 'any') return rule;
        return (board && ownScheduleColumnId(order, board.teams)) || null;
    };

    /** Card arrastado: id 'p:<id>' = faixa de prioridades; senão, coluna onde está. */
    const locate = (dndId: string): { order: DailyScheduleOrder; container: string } | null => {
        if (!board) return null;
        if (dndId.startsWith(OPEN_ID_PREFIX)) {
            const order = board.openOrders.find(o => o.id === stripPrefix(dndId));
            return order ? { order, container: OPEN } : null;
        }
        if (dndId.startsWith(PRIORITY_ID_PREFIX)) {
            const order = board.priorities.find(o => o.id === stripPrefix(dndId));
            return order ? { order, container: PRIORITY } : null;
        }
        for (const team of board.teams) {
            const order = (board.columns[team.id] || []).find(o => o.id === dndId);
            if (order) return { order, container: team.id };
        }
        return null;
    };

    const reorderWithin = (teamId: string, from: number, to: number) => {
        if (!board || readOnly || from === to || to < 0) return;
        const next: DailyScheduleBoard = {
            ...board,
            columns: { ...board.columns, [teamId]: arrayMove(board.columns[teamId], from, to) },
        };
        setBoard(next);
        scheduleSave(next);
    };

    const reorderPriorities = (from: number, to: number) => {
        if (!board || !canEditPriorities || from === to || from < 0 || to < 0 || to >= board.priorities.length) return;
        const priorities = arrayMove(board.priorities, from, to);
        setBoard({ ...board, priorities, prioritiesInheritedFrom: undefined });
        schedulePrioritySave(priorities);
    };

    /** Registra a movimentação (orders_daily_schedules_logs); não segura a tela. */
    const logMove = (order: DailyScheduleOrder, log: Omit<DailyScheduleMoveLog, 'contractId' | 'date' | 'orderId'>) => {
        if (contractId) void dataService.logDailyScheduleMove({ contractId, date, orderId: order.id, ...log });
    };

    /** OS's ABERTAS → OS's PRIORIDADE DE ATENDIMENTO na posição `index`. */
    const prioritize = (order: DailyScheduleOrder, index: number) => {
        if (!board || !canEditPriorities) return;
        const priorities = board.priorities.filter(o => o.id !== order.id);
        const position = Math.min(Math.max(index, 0), priorities.length);
        priorities.splice(position, 0, order);
        logMove(order, { action: 'prioritize', toPosition: position + 1 });
        setBoard({
            ...board,
            openOrders: board.openOrders.filter(o => o.id !== order.id),
            priorities,
            prioritiesInheritedFrom: undefined,
        });
        schedulePrioritySave(priorities);
    };

    /**
     * OS Autorizada na coluna da equipe → volta para PRIORIDADE (na posição `index`) ou para
     * ABERTAS. Sai da equipe só no dia; a OS continua Autorizada com a mesma equipe e líder.
     */
    const returnToStrip = (order: DailyScheduleOrder, fromTeamId: string, strip: StripKind, index: number) => {
        if (!board || readOnly || !canReturnFromTeam(order, strip)) return;
        const wasPrioritized = board.priorities.some(o => o.id === order.id);
        const columns = { ...board.columns, [fromTeamId]: (board.columns[fromTeamId] || []).filter(o => o.id !== order.id) };
        const priorities = board.priorities.filter(o => o.id !== order.id);
        let openOrders = board.openOrders.filter(o => o.id !== order.id);
        if (strip === PRIORITY) {
            priorities.splice(Math.min(Math.max(index, 0), priorities.length), 0, order);
        } else {
            openOrders = [...openOrders, order].sort(byRequestedAt);
        }
        const next: DailyScheduleBoard = { ...board, columns, priorities, openOrders, prioritiesInheritedFrom: undefined };
        setBoard(next);
        scheduleSave(next);
        schedulePrioritySave(priorities);
        logMove(order, { action: 'unassign_team', fromTeamId: board.teams.find(t => t.id === fromTeamId)?.teamId ?? fromTeamId });
        if (strip === OPEN && wasPrioritized) logMove(order, { action: 'unprioritize' });
        if (strip === PRIORITY && !wasPrioritized) logMove(order, { action: 'prioritize', toPosition: priorities.indexOf(order) + 1 });
        toast.success(`OS ${order.orderMask} voltou para ${strip === PRIORITY ? "OS's PRIORIDADE DE ATENDIMENTO" : "OS's ABERTAS"}`);
    };

    /**
     * OS's PRIORIDADE DE ATENDIMENTO → de volta para OS's ABERTAS (ordem de abertura).
     * Bloqueado enquanto a OS estiver programada numa equipe no dia.
     */
    const unprioritize = (order: DailyScheduleOrder) => {
        if (!board || !canEditPriorities) return;
        if (placedTeamOf(order.id)) {
            toast.error(`A OS ${order.orderMask} está programada para a equipe ${scheduledTeamCode(order.id) || ''} e não volta para OS's ABERTAS. Retire-a da equipe antes.`);
            return;
        }
        logMove(order, { action: 'unprioritize' });
        const priorities = board.priorities.filter(o => o.id !== order.id);
        const openOrders = [...board.openOrders.filter(o => o.id !== order.id), order].sort(byRequestedAt);
        setBoard({ ...board, priorities, openOrders, prioritiesInheritedFrom: undefined });
        schedulePrioritySave(priorities);
    };

    const handleConflict = (err: any, fallback: string) => {
        if (errorMessage(err) === ORDER_STATUS_CONFLICT) {
            toast.error('A OS mudou de situação em outro lugar. O quadro foi atualizado.');
        } else {
            toast.error(`${fallback}: ${errorMessage(err)}`);
        }
        void loadBoard();
    };

    /** Atualiza a OS na faixa e a coloca na coluna da equipe (tirando de qualquer outra). */
    const placeInTeam = (current: DailyScheduleBoard, updated: DailyScheduleOrder, team: DailyScheduleTeam, index: number): DailyScheduleBoard => {
        const columns: Record<string, DailyScheduleOrder[]> = {};
        for (const [teamId, list] of Object.entries(current.columns)) {
            columns[teamId] = list.filter(o => o.id !== updated.id);
        }
        const target = [...(columns[team.id] || [])];
        target.splice(Math.min(index, target.length), 0, updated);
        columns[team.id] = target;
        return {
            ...current,
            priorities: current.priorities.map(o => (o.id === updated.id ? updated : o)),
            columns,
        };
    };

    /** Equipe em cuja coluna a OS já está neste dia (cada OS entra numa equipe só). */
    const placedTeamOf = (orderId: string): string | undefined => {
        if (!board) return undefined;
        return Object.keys(board.columns).find(teamId => board.columns[teamId].some(o => o.id === orderId));
    };

    /** Código da equipe em cuja coluna a OS já está programada no dia ('' se a equipe não tiver código). */
    const scheduledTeamCode = (orderId: string): string | undefined => {
        const teamId = placedTeamOf(orderId);
        if (!teamId) return undefined;
        return board?.teams.find(t => t.id === teamId)?.code || '';
    };

    /**
     * OS Autorizada para outra equipe (da faixa de prioridade ou de outra coluna): atualiza na
     * OS a equipe responsável e o líder (só se ela ainda estiver Autorizada) e a coloca na coluna.
     */
    const moveAuthorized = async (order: DailyScheduleOrder, team: DailyScheduleTeam, index: number) => {
        if (!board) return;
        const previous = board;
        const fromTeamId = order.teamId;
        const next = placeInTeam(board, { ...order, ...teamFields(team) }, team, index);
        setBoard(next);
        try {
            await dataService.moveAuthorizedOrderToScheduleTeam(order.id, team);
            logMove(order, { action: 'change_team', fromTeamId, toTeamId: team.teamId, toPosition: index + 1 });
            toast.success(`OS ${order.orderMask} movida para ${team.code} (líder ${team.leaderName})`);
            scheduleSave(next);
        } catch (err) {
            setBoard(previous);
            handleConflict(err, 'Erro ao mover a OS');
        }
    };

    /** OS que já tem a equipe definida: entra na coluna da própria equipe (sem mudar a OS). */
    const placeInOwnTeam = (order: DailyScheduleOrder, team: DailyScheduleTeam, index: number) => {
        if (!board) return;
        const next = placeInTeam(board, order, team, index);
        setBoard(next);
        scheduleSave(next);
        logMove(order, { action: 'assign_team', toTeamId: team.teamId, toPosition: index + 1 });
        toast.success(`OS ${order.orderMask} programada para ${team.code}`);
    };

    const confirmAuthorization = async (planId?: string) => {
        if (!pendingAuth || !board) return;
        const { order, team, index } = pendingAuth;
        setAuthSaving(true);
        try {
            await dataService.authorizeOrderToScheduleTeam(order.id, team, planId);
            logMove(order, { action: 'authorize_team', toTeamId: team.teamId, toPosition: index + 1 });
            const authorized: DailyScheduleOrder = {
                ...order,
                statusId: DAILY_SCHEDULE_STATUS.AUTHORIZED,
                statusCode: 'AU',
                statusDescription: 'AUTORIZADA',
                ...teamFields(team),
            };
            setBoard(current => {
                if (!current) return current;
                const next = placeInTeam(current, authorized, team, index);
                scheduleSave(next);
                return next;
            });
            toast.success(`OS ${order.orderMask} autorizada para ${team.code}`);
            setPendingAuth(null);
        } catch (err) {
            setPendingAuth(null);
            handleConflict(err, 'Erro ao autorizar a OS');
        } finally {
            setAuthSaving(false);
        }
    };

    /** Equipe sem turno: lança o escolhido e só então autoriza; se falhar, fecha a janela. */
    const authorizeWithShift = async (planId: string | undefined, shift: ShiftType) => {
        if (!pendingAuth) return;
        let ran = false;
        setAuthSaving(true);
        await shiftThenRun(pendingAuth.team.teamId, shift, () => {
            ran = true;
            void confirmAuthorizationRef.current(planId);
        });
        if (!ran) {
            setAuthSaving(false);
            setPendingAuth(null);
        }
    };
    confirmAuthorizationRef.current = confirmAuthorization;

    /** Regra única para arraste e menu "Mover para…". */
    const requestMove = (order: DailyScheduleOrder, from: string, to: string, index: number, confirmed = false) => {
        if (!board) return;
        if (isScheduleLocked(order)) {
            toast.error(`A OS ${order.orderMask} está em execução e não pode ser movimentada.`);
            return;
        }
        // Da coluna da equipe para uma faixa: só a Autorizada volta.
        if (from !== OPEN && from !== PRIORITY && (to === OPEN || to === PRIORITY)) {
            if (canReturnFromTeam(order, to as StripKind)) returnToStrip(order, from, to as StripKind, index);
            else if (canReturnFromTeam(order, PRIORITY)) toast.error("OS programada numa equipe não volta para OS's ABERTAS. Devolva-a para OS's PRIORIDADE DE ATENDIMENTO.");
            else toast.error('Só OS Autorizada ou Suspensa volta da equipe para as faixas. Esta só é reordenada na própria coluna.');
            return;
        }
        if (from === OPEN || to === OPEN) {
            if (from === OPEN && to === PRIORITY) prioritize(order, index);
            else if (from === PRIORITY && to === OPEN) unprioritize(order);
            else if (from === OPEN && to !== OPEN) toast.error("Envie a OS para OS's PRIORIDADE DE ATENDIMENTO antes de programá-la para uma equipe.");
            else if (from !== OPEN) toast.error("A sequência da equipe não volta para OS's ABERTAS.");
            return;
        }
        if (to === PRIORITY) {
            if (from === PRIORITY) {
                reorderPriorities(board.priorities.findIndex(o => o.id === order.id), index);
            } else {
                toast.error("A sequência da equipe não volta para a faixa. Para mudar a prioridade, reordene em OS's PRIORIDADE DE ATENDIMENTO.");
            }
            return;
        }
        if (readOnly) return;
        const team = board.teams.find(t => t.id === to);
        if (!team) return;
        /** A OS vai ENTRAR na equipe: se ela está sem turno no dia, pede confirmação antes. */
        const enter = (run: () => void) => {
            if (!confirmed && isUnavailable(team.teamId)) setPendingUnavailable({ order, team, index, from, to });
            else run();
        };

        if (from === PRIORITY) {
            const placed = placedTeamOf(order.id);
            if (placed && canChangeTeam(order) && placed !== team.id) {
                // Já está noutra coluna: troca de equipe (sai de lá).
                enter(() => void moveAuthorized(order, team, index));
                return;
            }
            if (placed) {
                const placedCode = board.teams.find(t => t.id === placed)?.code || '';
                toast.info(`A OS ${order.orderMask} já está programada para a equipe ${placedCode} neste dia.`);
                return;
            }
            const rule = columnRule(order);
            if (rule === 'any' && order.statusId === DAILY_SCHEDULE_STATUS.EVALUATION) {
                // Em Avaliação: autoriza para a equipe escolhida (mesmo já tendo outra informada).
                setPendingAuth({ order, team, index });
            } else if (rule === 'any') {
                // Autorizada: mesmo líder/equipe só entra na coluna; outro líder troca equipe e líder na OS.
                if (order.teamId === team.teamId && order.teamLeaderId === team.leaderId) enter(() => placeInOwnTeam(order, team, index));
                else enter(() => void moveAuthorized(order, team, index));
            } else if (rule === team.id) {
                enter(() => placeInOwnTeam(order, team, index));
            } else if (rule) {
                const own = board.teams.find(t => t.id === rule);
                toast.error(`A OS ${order.orderMask} já tem equipe definida e só pode ir para ${own ? `o líder ${own.leaderName} (${own.code})` : 'a própria equipe'}.`);
            } else {
                toast.error('Só OSs Em Avaliação (qualquer equipe) ou com equipe já definida (só a própria equipe) vão para uma equipe.');
            }
            return;
        }
        if (from === to) {
            const oldIndex = board.columns[to].findIndex(o => o.id === order.id);
            reorderWithin(to, oldIndex, Math.min(index, board.columns[to].length - 1));
            return;
        }
        if (canChangeTeam(order)) {
            enter(() => void moveAuthorized(order, team, index));
            return;
        }
        toast.error('Só OS Autorizada troca de equipe. Esta só é reordenada na própria coluna.');
    };
    requestMoveRef.current = requestMove;

    // ── Drag & drop ───────────────────────────────────────────────────────────
    const sensors = useSensors(
        useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
        // Arraste só pela alça ⠿ (touch-none): ativa rápido; o resto do cartão rola normalmente.
        useSensor(TouchSensor, { activationConstraint: { delay: 100, tolerance: 8 } }),
        useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
    );

    // ── Membros entre equipes (empréstimo) ───────────────────────────────────
    const moveMember = async (member: DailyScheduleTeamMember, fromTeamId: string, toColumnId: string) => {
        const target = board?.teams.find(t => t.id === toColumnId);
        // Colunas sem líder atual (histórico) não recebem membros.
        if (!target?.leaderId || target.teamId === fromTeamId) return;
        const apply = (teamId: string) => setBoard(current => current && { ...current, teams: moveTeamMember(current.teams, member.id, teamId) });
        apply(target.teamId);
        try {
            await dataService.moveDailyScheduleMember(member.id, target.teamId);
            toast.success(`${member.name} agora está na equipe ${target.code}`);
        } catch (err) {
            apply(fromTeamId);
            toast.error(`Membro não movido: ${errorMessage(err)}`);
        }
    };

    const handleDragStart = ({ active: dragged }: DragStartEvent) => {
        const data = dragged.data.current as any;
        if (data?.member) {
            setActiveMember({ member: data.member, fromTeamId: data.fromTeamId });
            return;
        }
        const found = locate(String(dragged.id));
        if (found) setActive(found);
    };

    const handleDragEnd = ({ active: dragged, over }: DragEndEvent) => {
        const current = active;
        setActive(null);
        if (activeMember) {
            setActiveMember(null);
            const target: string | undefined = (over?.data.current as any)?.container
                ?? (over && String(over.id).startsWith('team:') ? String(over.id).slice(5) : undefined);
            if (target) void moveMember(activeMember.member, activeMember.fromTeamId, target);
            return;
        }
        if (!current || !over || !board) return;

        const overId = String(over.id);
        if (String(dragged.id) === overId) return;
        const to: string | undefined = (over.data.current as any)?.container
            ?? (overId.startsWith('team:') ? overId.slice(5) : undefined);
        if (!to) return;

        let index: number;
        if (to === PRIORITY) {
            const overIndex = board.priorities.findIndex(o => o.id === stripPrefix(overId));
            // Solto na faixa (fora de um card): vindo de ABERTAS entra no fim.
            index = overIndex >= 0 ? overIndex : board.priorities.length - (current.container === PRIORITY ? 1 : 0);
        } else if (to === OPEN) {
            index = 0;
        } else {
            const column = board.columns[to] || [];
            const overIndex = column.findIndex(o => o.id === overId);
            index = overIndex >= 0 ? overIndex : column.length;
        }
        requestMove(current.order, current.container, to, index);
    };

    const acceptsDrop = (teamId: string): boolean | undefined => {
        if (activeMember) {
            const target = board?.teams.find(t => t.id === teamId);
            return !!target?.leaderId && target.teamId !== activeMember.fromTeamId;
        }
        if (!active) return undefined;
        if (active.container === OPEN) return false;
        if (active.container === PRIORITY) {
            const placed = placedTeamOf(active.order.id);
            if (placed) return canChangeTeam(active.order) && placed !== teamId;
            const rule = columnRule(active.order);
            return rule === 'any' || rule === teamId;
        }
        return active.container === teamId || canChangeTeam(active.order);
    };

    // ── Menu de ações (alternativa ao arraste) ───────────────────────────────
    const openActions = (order: DailyScheduleOrder, container: string) => {
        // Dia passado ou sem canCreate: nada a mover.
        if (!board || readOnly || isScheduleLocked(order)) return;
        const list = container === PRIORITY ? board.priorities : container === OPEN ? board.openOrders : board.columns[container] || [];
        setActionTarget({ order, container, index: list.findIndex(o => o.id === order.id), total: list.length });
    };

    const openOrder = async (order: DailyScheduleOrder) => {
        if (!onSelectOrder) return;
        try {
            const full = await dataService.getOrderById(order.id);
            if (full) onSelectOrder(full);
            else toast.error('OS não encontrada.');
        } catch {
            toast.error('Erro ao abrir a OS.');
        }
    };

    // ── Render ────────────────────────────────────────────────────────────────
    const stripLists: Record<StripKind, DailyScheduleOrder[]> = {
        open: board?.openOrders || [],
        priority: board?.priorities || [],
    };
    const rankById = useMemo(
        () => new Map((board?.priorities || []).map((o, idx) => [o.id, idx + 1])),
        [board?.priorities],
    );
    const stripOptions = (strip: StripKind, field: 'unit' | 'tag') =>
        uniqueOptions(stripLists[strip].map(o => (field === 'unit' ? [o.unitId, o.unitDescription] : [o.assetTagId, o.assetTagDescription])));
    const labelsOf = (values: string[], options: Array<{ value: string; label: string }>) =>
        values.length === 1 ? (options.find(o => o.value === values[0])?.label || values) : values;

    const dateLabel = formatDateInBrazil(`${date}T12:00:00`, 'date', 'pt-BR', {
        weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric',
    });

    const saveLabel: Record<SaveState, string> = {
        idle: '',
        pending: 'Alterações pendentes…',
        saving: 'Salvando…',
        saved: 'Sequência salva',
        error: 'Erro ao salvar',
    };

    // Opções do filtro: só a descrição (sem o código); sem descrição, cai no rótulo completo.
    const contractOptions = contractFilterOptions(contracts.map(c => ({ ...c, description: c.description || contractLabel(c) })));

    const teamFilterOptions = (board?.teams || []).map(t => ({
        value: t.id,
        label: `${t.code} · ${t.leaderName}`,
        parentId: t.parentId,
    }));
    // Filtro salvo pode citar equipe que saiu do contrato: só valem as que estão no quadro
    // (nenhuma válida = todas, para o quadro não abrir vazio).
    const activeTeamFilter = board ? teamFilter.filter(id => board.teams.some(t => t.id === id)) : teamFilter;
    // Com OS programada primeiro, depois os sem OS; cada grupo em ordem alfabética do líder.
    const visibleTeams = board
        ? sortTeamsByScheduledLoad(board.teams, board.columns, availability).filter(t => activeTeamFilter.length === 0 || activeTeamFilter.includes(t.id))
        : [];

    const totalScheduled = board ? Object.values(board.columns).reduce((acc, list) => acc + list.length, 0) : 0;
    const teamsWithOrders = board ? Object.values(board.columns).filter(list => list.length > 0).length : 0;

    // ── Relatório PDF: o que está na tela (equipes do filtro EQ.RESPONSAVEL e filtros da faixa de prioridade).
    const toReportOrder = (o: DailyScheduleOrder): DailyScheduleReportOrder => ({
        orderMask: o.orderMask,
        statusLabel: o.statusDescription || o.statusCode,
        priorityCode: o.priorityCode,
        unitDescription: o.unitDescription,
        assetTag: [o.assetTagDescription, o.assetTagSubDescription].filter(Boolean).join(' / '),
        requestedServices: o.requestedServices,
        responsibleTeam: [o.teamCode, o.teamLeaderName].filter(Boolean).join(' | '),
    });
    /** Apelido com o código do cargo atual, como no card da equipe. */
    const withJobCode = (name: string, userId: string) => nameWithCode(name, jobOfUser(jobDirectory, userId)?.code);
    const memberLabels = (team: DailyScheduleTeam) => (team.members || []).map(m => withJobCode(m.name, m.id));
    const scheduledTeams = visibleTeams.filter(t => (board?.columns[t.id] || []).length > 0);
    const reportTeams: DailyScheduleReportTeam[] = scheduledTeams
        .map(t => ({ code: t.code, name: t.name, leaderName: t.leaderName, orders: (board?.columns[t.id] || []).map(toReportOrder) }));
    const reportEmptyTeams = visibleTeams
        .filter(t => (board?.columns[t.id] || []).length === 0)
        .map(t => `${t.code} (${t.leaderName})`);
    const reportPriorities: DailyScheduleReportPriority[] = filterStrip(board?.priorities || [], stripFilters.priority)
        .map(o => ({ ...toReportOrder(o), rank: rankById.get(o.id) || 0, scheduledTeamCode: scheduledTeamCode(o.id) }));
    const reportFilters = [
        activeTeamFilter.length > 0 ? `${activeTeamFilter.length} equipe(s) selecionada(s)` : '',
        stripFilters.priority.unit.length > 0 ? `unidade (prioridade): ${stripOptions(PRIORITY, 'unit').filter(o => stripFilters.priority.unit.includes(o.value)).map(o => o.label).join(', ')}` : '',
        stripFilters.priority.tag.length > 0 ? `setor (prioridade): ${stripOptions(PRIORITY, 'tag').filter(o => stripFilters.priority.tag.includes(o.value)).map(o => o.label).join(', ')}` : '',
        stripFilters.priority.search.trim() ? `busca (prioridade): "${stripFilters.priority.search.trim()}"` : '',
    ].filter(Boolean).join(' · ');

    /** Faixa horizontal OS's ABERTAS ou OS's PRIORIDADE DE ATENDIMENTO (mesmo layout, filtros próprios). */
    const renderStrip = (strip: StripKind) => {
        if (!board) return null;
        const isOpen = strip === OPEN;
        const collapsed = collapsedStrips[strip];
        const list = stripLists[strip];
        const filter = stripFilters[strip];
        const hasStripFilter = filter.unit.length > 0 || filter.tag.length > 0 || filter.search.trim() !== '';
        const filtered = filterStrip(list, filter);
        const unitOptions = stripOptions(strip, 'unit');
        const tagOptions = stripOptions(strip, 'tag');
        const prefix = isOpen ? OPEN_ID_PREFIX : PRIORITY_ID_PREFIX;
        const emptyText = list.length > 0
            ? 'Nenhuma OS encontrada com os filtros.'
            : isOpen
                ? "Todas as OSs abertas já estão em OS's PRIORIDADE DE ATENDIMENTO."
                : isPast ? 'Nenhuma prioridade registrada neste dia.' : "Arraste OSs de OS's ABERTAS para cá.";
        const header = (
            <>
                <div className={`flex flex-wrap items-center gap-3 ${collapsed ? '' : 'mb-1'}`}>
                    <button
                        type="button"
                        onClick={() => toggleStrip(strip)}
                        aria-expanded={!collapsed}
                        aria-label={`${collapsed ? 'Expandir' : 'Recolher'} ${isOpen ? "OS's abertas" : "OS's prioridade de atendimento"}`}
                        title={collapsed ? 'Expandir' : 'Recolher'}
                        className="flex items-center justify-center w-7 h-7 -ml-1 rounded-lg text-slate-400 hover:text-primary hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
                    >
                        <span className={`material-symbols-outlined text-[22px] transition-transform ${collapsed ? '-rotate-90' : ''}`}>expand_more</span>
                    </button>
                    <h3 className="font-extrabold text-slate-900 dark:text-white">{isOpen ? "OS's ABERTAS" : "OS's PRIORIDADE DE ATENDIMENTO"}</h3>
                    <span className={`text-xs font-black rounded-lg px-2 py-0.5 ${isOpen
                        ? 'text-sky-700 dark:text-sky-400 bg-sky-500/15'
                        : 'text-amber-700 dark:text-amber-400 bg-amber-500/15'}`}
                    >
                        {filtered.length !== list.length ? `${filtered.length} de ${list.length}` : list.length}
                    </span>
                    {canEditPriorities && !collapsed && (
                        <span className="hidden lg:flex items-center gap-1 text-[11px] font-semibold text-slate-400">
                            <span className="material-symbols-outlined text-[14px]">{isOpen ? 'south' : 'swap_horiz'}</span>
                            {isOpen ? "Arraste para OS's PRIORIDADE DE ATENDIMENTO para priorizar" : 'Arraste para ordenar: à esquerda, mais prioritária'}
                        </span>
                    )}
                    {!collapsed && <div className="flex flex-wrap items-center gap-2 ml-auto w-full lg:w-auto">
                        <FilterSelect
                            autoWidth
                            label="UNIDADE"
                            value={labelsOf(filter.unit, unitOptions)}
                            options={unitOptions}
                            onClick={() => setStripFilterModal({ strip, field: 'unit' })}
                            onClear={() => patchStripFilter(strip, { unit: [] })}
                            disabled={unitOptions.length === 0}
                        />
                        <FilterSelect
                            label="SETOR"
                            value={labelsOf(filter.tag, tagOptions)}
                            options={tagOptions}
                            onClick={() => setStripFilterModal({ strip, field: 'tag' })}
                            onClear={() => patchStripFilter(strip, { tag: [] })}
                            disabled={tagOptions.length === 0}
                        />
                        {hasStripFilter && (
                            <button
                                type="button"
                                onClick={() => patchStripFilter(strip, EMPTY_STRIP_FILTER)}
                                className="flex items-center gap-1 h-[42px] px-3 rounded-xl text-xs font-black uppercase tracking-wider text-slate-500 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:text-primary hover:border-primary transition-colors"
                                title="Limpar unidade, setor e busca desta faixa"
                            >
                                <span className="material-symbols-outlined text-[16px]">filter_alt_off</span>
                                Limpar
                            </button>
                        )}
                        <SearchInput
                            value={filter.search}
                            onChange={e => patchStripFilter(strip, { search: e.target.value })}
                            onClear={() => patchStripFilter(strip, { search: '' })}
                            placeholder="Buscar OS, unidade, serviço..."
                            className="h-[42px]!"
                            containerClassName="w-full sm:w-64"
                        />
                    </div>}
                </div>
                {!isOpen && !collapsed && board.prioritiesInheritedFrom && (
                    <p className="flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-400 mb-1">
                        <span className="material-symbols-outlined text-[14px]">content_copy</span>
                        Prioridade deste dia ainda não registrada — partindo da de {formatDateInBrazil(`${board.prioritiesInheritedFrom}T12:00:00`, 'date', 'pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })}. Reordene para registrar.
                    </p>
                )}
            </>
        );
        const fromOtherStrip = !!active && active.container !== strip && (active.container === OPEN || active.container === PRIORITY);
        const fromTeamColumn = !!active && active.container !== OPEN && active.container !== PRIORITY;
        // PRIORIDADE → ABERTAS: recusado se a OS já está programada numa equipe.
        const blockedToOpen = isOpen && !!active && active.container === PRIORITY && !!placedTeamOf(active.order.id);
        return (
            <PriorityStrip
                containerId={strip}
                className={`rounded-2xl border mb-4 ${collapsed ? 'px-4 py-2.5' : 'p-4'} ${isOpen
                    ? 'bg-sky-50/50 dark:bg-sky-950/20 border-sky-200/50 dark:border-sky-800/30'
                    : 'bg-amber-50/50 dark:bg-amber-950/20 border-amber-200/50 dark:border-amber-800/30'}`}
                header={header}
                collapsed={collapsed}
                accepting={canEditPriorities && ((fromOtherStrip && !blockedToOpen) || (fromTeamColumn && canReturnFromTeam(active!.order, strip)))}
                refusing={blockedToOpen || (fromTeamColumn && !canReturnFromTeam(active!.order, strip))}
                itemIds={filtered.map(o => `${prefix}${o.id}`)}
            >
                    {filtered.length > 0 ? (
                        filtered.map(order => (
                            <PriorityOrderCard
                                key={order.id}
                                order={order}
                                variant={strip}
                                rank={isOpen ? undefined : rankById.get(order.id) || 0}
                                scheduledTeamCode={scheduledTeamCode(order.id)}
                                disabled={!canEditPriorities}
                                onOpenActions={() => openActions(order, strip)}
                                onOpenOrder={() => openOrder(order)}
                            />
                        ))
                    ) : (
                        <div className="w-full flex items-center justify-center text-xs font-bold text-slate-400">{emptyText}</div>
                    )}
            </PriorityStrip>
        );
    };

    const refreshBoard = () => {
        if (refreshing || loading) return;
        const startedAt = Date.now();
        setRefreshing(true);
        flushSave();
        refetchAvailability();
        void loadBoard(true).finally(() => {
            setTimeout(() => setRefreshing(false), Math.max(0, 700 - (Date.now() - startedAt)));
        });
    };

    const dayArrow = isV2
        ? `flex h-full w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-fg-muted hover:text-brand ${TOOLBAR_FOCUS}`
        : 'p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700';

    return (
        <div className="flex-1 overflow-y-auto no-scrollbar p-4 space-y-4 animate-in fade-in slide-in-from-bottom-2 duration-300">
            {/* Título + resumo do dia */}
            <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
                <div>
                    <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Programação Diária</h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">Priorize as OSs abertas, distribua entre as equipes e ordene a execução do dia.</p>
                </div>
                {board && contract && (
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-black" aria-label="Resumo do dia">
                        {!isPast && (
                            <span className="rounded-lg px-2 py-1 text-sky-700 dark:text-sky-400 bg-sky-500/15">
                                {board.openOrders.length} {board.openOrders.length === 1 ? 'aberta' : 'abertas'}
                            </span>
                        )}
                        <span className="rounded-lg px-2 py-1 text-amber-700 dark:text-amber-400 bg-amber-500/15">
                            {board.priorities.length} {board.priorities.length === 1 ? 'prioritária' : 'prioritárias'}
                        </span>
                        <span className="rounded-lg px-2 py-1 text-emerald-700 dark:text-emerald-400 bg-emerald-500/15">
                            {totalScheduled} programada{totalScheduled === 1 ? '' : 's'} em {teamsWithOrders} {teamsWithOrders === 1 ? 'equipe' : 'equipes'}
                        </span>
                    </div>
                )}
            </div>

            {/* Filtros (esquerda) + dia (centro, ocupa o que sobra) + ações (direita) */}
            <div className={`flex flex-col md:flex-row md:items-center md:justify-between ${isV2 ? '-mx-4 gap-x-2 gap-y-1 border-y border-fg/10 bg-surface px-4 py-1 md:flex-wrap' : 'gap-3'}`}>
                <div className={isV2 ? 'flex min-w-0 max-w-full flex-wrap items-center gap-x-2' : 'flex flex-col sm:flex-row sm:items-center gap-3 w-full md:w-auto'}>
                    <FilterSelect
                        autoWidth
                        label="Contrato"
                        value={contract ? (contract.description || contractLabel(contract)) : ''}
                        onClick={() => setContractModalOpen(true)}
                        disabled={contractsLoading}
                        required
                    />
                    <TreeFilterSelect
                        label="Equipe responsável"
                        value={activeTeamFilter}
                        options={teamFilterOptions}
                        onChange={setTeamFilter}
                        onClear={() => setTeamFilter([])}
                        disabled={!board || board.teams.length === 0}
                    />
                    {isV2 ? (
                        <ToolbarButton
                            label="Atualizar a programação"
                            icon="refresh"
                            onClick={refreshBoard}
                            disabled={!contract}
                            className={`disabled:pointer-events-none disabled:opacity-50 ${refreshing || loading ? '[&_.material-symbols-outlined]:animate-spin' : ''}`}
                        />
                    ) : (
                        <button
                            type="button"
                            onClick={refreshBoard}
                            disabled={!contract}
                            className="self-start sm:self-auto shrink-0 flex items-center justify-center w-[42px] h-[42px] rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-sm text-slate-500 hover:text-primary hover:border-primary disabled:opacity-50 disabled:pointer-events-none transition-colors"
                            title="Atualizar a programação"
                            aria-label="Atualizar a programação"
                        >
                            <span className={`material-symbols-outlined text-[20px] ${refreshing || loading ? 'animate-spin' : ''}`}>refresh</span>
                        </button>
                    )}
                </div>

                {/* Dia: no Atual, estica entre os filtros e as ações; no Novo, pílula do tamanho do texto (celular: linha própria, largura total) */}
                <div className={`flex items-center gap-2 w-full md:w-auto ${isV2 ? 'md:mr-auto' : 'md:flex-1 md:min-w-[260px]'}`}>
                    <div className={`relative flex flex-1 items-center ${isV2 ? TOOLBAR_PILL : 'gap-1 h-[52px] px-1 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-sm'}`}>
                        <button type="button" onClick={() => changeDate(shiftDate(date, -1))} className={dayArrow} title="Dia anterior" aria-label="Dia anterior">
                            <span aria-hidden="true" className={`material-symbols-outlined text-lg ${isV2 ? '' : 'text-slate-400'}`}>chevron_left</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setCalendarOpen(open => !open)}
                            className={isV2
                                ? `flex h-full flex-1 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-2 hover:text-brand ${TOOLBAR_FOCUS}`
                                : 'flex flex-1 items-center gap-2 px-2 py-1.5 justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700'}
                            title="Escolher dia"
                            aria-expanded={calendarOpen}
                        >
                            <span aria-hidden="true" className={`material-symbols-outlined text-lg ${isV2 ? '' : 'text-primary'}`}>calendar_month</span>
                            <span className={isV2 ? 'font-semibold tabular-nums capitalize' : 'text-sm font-bold text-slate-900 dark:text-white capitalize'}>{dateLabel}</span>
                        </button>
                        <button type="button" onClick={() => changeDate(shiftDate(date, 1))} className={dayArrow} title="Próximo dia" aria-label="Próximo dia">
                            <span aria-hidden="true" className={`material-symbols-outlined text-lg ${isV2 ? '' : 'text-slate-400'}`}>chevron_right</span>
                        </button>
                        {calendarOpen && (
                            <>
                                <div className="fixed inset-0 z-40" onClick={() => setCalendarOpen(false)} />
                                <div className="absolute left-1/2 -translate-x-1/2 top-full mt-2 z-50 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 shadow-xl p-2">
                                    <Calendar value={date} onChange={changeDate} />
                                </div>
                            </>
                        )}
                    </div>
                    {date !== today && (
                        <button
                            type="button"
                            onClick={() => changeDate(today)}
                            className={isV2
                                ? `h-11 shrink-0 cursor-pointer rounded-full border-y-4 border-transparent bg-brand-soft bg-clip-padding px-3.5 text-label font-semibold text-brand ${TOOLBAR_FOCUS}`
                                : 'h-[52px] shrink-0 px-4 rounded-xl text-xs font-black uppercase tracking-wider text-primary bg-primary/10 hover:bg-primary/15'}
                        >
                            Hoje
                        </button>
                    )}
                </div>

                <div className="flex flex-wrap items-center gap-2 md:justify-end">
                    {saveState !== 'idle' && (
                        <span className={`flex items-center gap-1 text-xs font-bold ${saveState === 'error' ? 'text-rose-500' : 'text-slate-400'}`}>
                            <span className="material-symbols-outlined text-[16px]">
                                {saveState === 'saved' ? 'cloud_done' : saveState === 'error' ? 'cloud_off' : 'cloud_sync'}
                            </span>
                            {saveLabel[saveState]}
                        </span>
                    )}
                    <button
                        type="button"
                        onClick={() => setAvailabilityOpen(true)}
                        // Turno ainda gravando: o calendário abriria sem ele e confirmar o apagaria.
                        disabled={!contract?.providerDepartmentId || isSavingShift}
                        className="flex items-center gap-1.5 h-8 px-3 shrink-0 rounded-[8px] text-[11px] font-black uppercase tracking-wider text-primary bg-primary/10 border border-primary/30 hover:bg-primary/20 active:scale-95 transition-all shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
                        title="Disponibilidade das equipes"
                    >
                        <span className="material-symbols-outlined text-[16px]" aria-hidden="true">event_available</span>
                        DISPONIBILIDADE
                    </button>
                    <DailySchedulePDFButton
                        contractLabel={contract ? (contract.description || contractLabel(contract)) : ''}
                        date={date}
                        dateLabel={dateLabel}
                        filtersLabel={reportFilters}
                        teams={reportTeams}
                        emptyTeams={reportEmptyTeams}
                        priorities={reportPriorities}
                        disabled={!board || loading}
                    />
                    <button
                        type="button"
                        onClick={() => setWhatsAppOpen(true)}
                        disabled={!board || loading}
                        className="flex items-center justify-center w-8 h-8 shrink-0 rounded-[8px] font-bold bg-[#25D366]/10 dark:bg-[#25D366]/20 border border-[#25D366]/40 text-[#1ea952] hover:bg-[#25D366]/20 active:scale-95 transition-all shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
                        title="Mensagem para o WhatsApp"
                        aria-label="Mensagem para o WhatsApp"
                    >
                        <FaWhatsapp className="text-[14px]" />
                    </button>
                </div>
            </div>

            {/* Avisos */}
            {isPast && contract && (
                <div className="flex items-center gap-2 rounded-xl bg-slate-100 dark:bg-slate-800 p-3 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    <span className="material-symbols-outlined text-[18px]">history</span>
                    Dia passado — somente leitura. Exibindo o que foi programado neste dia.
                </div>
            )}
            {!isPast && !hasCreatePermission && contract && (
                <div className="flex items-center gap-2 rounded-xl bg-slate-100 dark:bg-slate-800 p-3 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    <span className="material-symbols-outlined text-[18px]">visibility</span>
                    Você tem acesso só de visualização à programação diária.
                </div>
            )}
            {board && !board.supported && (
                <div className="flex items-center gap-2 rounded-xl bg-amber-500/10 p-3 text-xs font-semibold text-amber-700 dark:text-amber-400">
                    <span className="material-symbols-outlined text-[18px]">warning</span>
                    A sequência do dia e as prioridades ainda não podem ser salvas (migration 20261110 pendente). Autorizações e trocas de equipe funcionam normalmente.
                </div>
            )}

            {!contractId ? (
                <div className="flex flex-col items-center justify-center py-20 text-center">
                    <span className="material-symbols-outlined text-5xl text-slate-300 mb-3">contract</span>
                    <p className="font-black text-slate-500">Selecione um contrato</p>
                    <p className="text-xs text-slate-400">A programação é feita por contrato e por dia.</p>
                </div>
            ) : contract && !contract.providerDepartmentId ? (
                <div className="flex flex-col items-center justify-center py-20 text-center">
                    <span className="material-symbols-outlined text-5xl text-slate-300 mb-3">domain_disabled</span>
                    <p className="font-black text-slate-500">Contrato sem departamento prestador</p>
                    <p className="text-xs text-slate-400">Cadastre o departamento prestador no contrato para listar as equipes.</p>
                </div>
            ) : loading && !board ? (
                <div className="py-20"><Loading /></div>
            ) : board ? (
                <DndContext
                    sensors={sensors}
                    collisionDetection={collisionDetection}
                    onDragStart={handleDragStart}
                    onDragEnd={handleDragEnd}
                    onDragCancel={() => { setActive(null); setActiveMember(null); }}
                >
                    <div className={loading ? 'opacity-60 pointer-events-none transition-opacity' : 'transition-opacity'}>
                        {/* Faixas OS's ABERTAS (acima) e OS's PRIORIDADE DE ATENDIMENTO */}
                        {!isPast && renderStrip(OPEN)}
                        {(!isPast || board.priorities.length > 0) && renderStrip(PRIORITY)}

                        {/* Um card por líder (com a equipe dele) */}
                        <div className="flex items-center gap-2 mb-2">
                            <h3 className="font-extrabold text-slate-900 dark:text-white">Líderes</h3>
                            <span className="text-xs font-bold text-slate-400">
                                {activeTeamFilter.length > 0 ? `${visibleTeams.length} de ${board.teams.length}` : board.teams.length} líderes · {totalScheduled} OSs no dia
                            </span>
                        </div>
                        {board.teams.length === 0 ? (
                            <div className="flex flex-col items-center justify-center py-14 text-center rounded-2xl border-2 border-dashed border-slate-200 dark:border-white/10">
                                <span className="material-symbols-outlined text-4xl text-slate-300 mb-2">group_off</span>
                                <p className="font-black text-slate-500">Nenhuma equipe com líder</p>
                                <p className="text-xs text-slate-400">O departamento prestador deste contrato não tem equipes ativas com líder.</p>
                            </div>
                        ) : (
                            <div
                                ref={teamsScroll.ref}
                                onMouseDown={teamsScroll.onMouseDown}
                                onClickCapture={teamsScroll.onClickCapture}
                                className="flex gap-3 overflow-x-auto pb-4 items-stretch cursor-grab active:cursor-grabbing"
                            >
                                {visibleTeams.map(team => (
                                    <ScheduleTeamColumn
                                        key={team.id}
                                        team={team}
                                        orders={board.columns[team.id] || []}
                                        readOnly={readOnly}
                                        accepts={acceptsDrop(team.id)}
                                        availability={availability[team.teamId]}
                                        onToggleShift={toggleCardShift}
                                        canMoveMembers={!isPast}
                                        onSelectMember={(member, fromTeamId) => setMemberTarget({ member, fromTeamId })}
                                        onOpenActions={openActions}
                                        onOpenOrder={openOrder}
                                    />
                                ))}
                            </div>
                        )}
                    </div>

                    {/* No body: o overlay é position:fixed e um ancestral com transform/filter (animações
                        e fundos com blur do layout) o deslocaria para longe do mouse. */}
                    {createPortal(
                        <DragOverlay zIndex={1000}>
                            {activeMember ? <ScheduleMemberChip member={activeMember.member} /> : null}
                            {active ? <div className="w-[280px]"><ScheduleOrderCardView order={active.order} isOverlay showTeam={active.container === PRIORITY || active.container === OPEN} /></div> : null}
                        </DragOverlay>,
                        document.body,
                    )}
                </DndContext>
            ) : null}

            <Modal isOpen={contractModalOpen} onClose={() => setContractModalOpen(false)} title="Filtrar por Contrato" maxWidth="md" compact>
                <FilterSelectionContent
                    single
                    label="Contrato"
                    options={contractOptions}
                    initialValue={contractId ? [contractId] : []}
                    onConfirm={(values) => {
                        if (values[0]) changeContract(values[0]);
                        setContractModalOpen(false);
                    }}
                />
            </Modal>

            <Modal
                isOpen={!!stripFilterModal}
                onClose={() => setStripFilterModal(null)}
                title={`Filtrar por ${stripFilterModal?.field === 'unit' ? 'UNIDADE' : 'SETOR'}`}
                maxWidth="md"
                compact
            >
                {stripFilterModal && (
                    <FilterSelectionContent
                        key={`${stripFilterModal.strip}:${stripFilterModal.field}`}
                        label={stripFilterModal.field === 'unit' ? 'UNIDADE' : 'SETOR'}
                        options={stripOptions(stripFilterModal.strip, stripFilterModal.field)}
                        initialValue={stripFilters[stripFilterModal.strip][stripFilterModal.field]}
                        explicit
                        onConfirm={(values) => {
                            patchStripFilter(stripFilterModal.strip, { [stripFilterModal.field]: values });
                            setStripFilterModal(null);
                        }}
                    />
                )}
            </Modal>

            <ScheduleWhatsAppModal
                isOpen={whatsAppOpen}
                onClose={() => setWhatsAppOpen(false)}
                message={whatsAppOpen ? buildDailyScheduleMessage({
                    contractLabel: contract ? (contract.description || contractLabel(contract)) : '',
                    dateLabel,
                    // reportTeams segue a mesma ordem e filtro de scheduledTeams.
                    teams: reportTeams.map((team, i) => ({
                        ...team,
                        leaderName: withJobCode(scheduledTeams[i].leaderName, scheduledTeams[i].leaderId),
                        members: memberLabels(scheduledTeams[i]),
                    })),
                    // Mesma regra do título da equipe: descrição, sem o código.
                    emptyTeams: visibleTeams
                        .filter(t => (board?.columns[t.id] || []).length === 0)
                        .map(t => ({
                            label: `${t.name || t.code} (${withJobCode(t.leaderName, t.leaderId)})`,
                            members: memberLabels(t),
                        })),
                    priorities: reportPriorities,
                }) : ''}
            />

            <ScheduleUnavailableModal
                target={pendingUnavailable && { orderMask: pendingUnavailable.order.orderMask, team: pendingUnavailable.team }}
                onCancel={() => setPendingUnavailable(null)}
                onConfirm={shift => {
                    const pending = pendingUnavailable;
                    setPendingUnavailable(null);
                    if (!pending) return;
                    // Turno primeiro; o movimento é reavaliado com o quadro atual.
                    void shiftThenRun(pending.team.teamId, shift,
                        () => requestMoveRef.current(pending.order, pending.from, pending.to, pending.index, true));
                }}
            />

            {availabilityOpen && contract?.providerDepartmentId && (
                <ScheduleAvailabilityCalendarModal
                    companyId={contract.providerCompanyId}
                    departmentId={contract.providerDepartmentId}
                    date={date}
                    onClose={() => setAvailabilityOpen(false)}
                    onSaved={refetchAvailability}
                />
            )}

            <ScheduleAuthorizeModal
                order={pendingAuth?.order || null}
                team={pendingAuth?.team || null}
                isSaving={authSaving}
                unavailable={!isPast && !!pendingAuth && isUnavailable(pendingAuth.team.teamId)}
                onCancel={() => setPendingAuth(null)}
                onConfirm={(planId, shift) => {
                    if (shift) void authorizeWithShift(planId, shift);
                    else void confirmAuthorization(planId);
                }}
            />

            <ScheduleMemberTeamModal
                target={memberTarget}
                teams={board?.teams || []}
                onClose={() => setMemberTarget(null)}
                onSelect={team => {
                    if (memberTarget) void moveMember(memberTarget.member, memberTarget.fromTeamId, team.id);
                    setMemberTarget(null);
                }}
            />

            <ScheduleOrderActionsModal
                target={actionTarget}
                teams={board?.teams || []}
                unavailableTeamIds={isPast ? undefined : new Set((board?.teams || []).map(t => t.teamId).filter(isUnavailable))}
                placedTeamId={actionTarget?.container === PRIORITY ? placedTeamOf(actionTarget.order.id) : undefined}
                onClose={() => setActionTarget(null)}
                onMoveUp={() => {
                    if (actionTarget) {
                        if (actionTarget.container === PRIORITY) reorderPriorities(actionTarget.index, actionTarget.index - 1);
                        else reorderWithin(actionTarget.container, actionTarget.index, actionTarget.index - 1);
                    }
                    setActionTarget(null);
                }}
                onMoveDown={() => {
                    if (actionTarget) {
                        if (actionTarget.container === PRIORITY) reorderPriorities(actionTarget.index, actionTarget.index + 1);
                        else reorderWithin(actionTarget.container, actionTarget.index, actionTarget.index + 1);
                    }
                    setActionTarget(null);
                }}
                onPrioritize={() => {
                    if (actionTarget && board) prioritize(actionTarget.order, board.priorities.length);
                    setActionTarget(null);
                }}
                onUnprioritize={() => {
                    if (actionTarget) unprioritize(actionTarget.order);
                    setActionTarget(null);
                }}
                onReturnToStrip={(strip) => {
                    if (actionTarget && board) {
                        returnToStrip(actionTarget.order, actionTarget.container, strip, board.priorities.length);
                    }
                    setActionTarget(null);
                }}
                onMoveToTeam={(team) => {
                    if (actionTarget) {
                        const index = board?.columns[team.id]?.length ?? 0;
                        requestMove(actionTarget.order, actionTarget.container, team.id, index);
                    }
                    setActionTarget(null);
                }}
            />
        </div>
    );
};

export default OrdersDailyScheduleScreen;
