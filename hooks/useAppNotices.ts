import { useState, useEffect, useCallback, useRef } from 'react';
import { SystemNotice, NoticeFilters } from '../types';
import { appNoticesService } from '../services/core/appNoticesService';

const NOTICES_CHANGED_EVENT = 'app-notices-changed';

export const emitNoticesChanged = () => {
  window.dispatchEvent(new CustomEvent(NOTICES_CHANGED_EVENT));
};

const NOTICE_VIEWED_EVENT = 'app-notice-viewed';

/** Avisa as listas abertas do novo contador, sem recarregar os avisos. */
export const emitNoticeViewed = (id: number, viewCount: number) => {
  window.dispatchEvent(new CustomEvent(NOTICE_VIEWED_EVENT, { detail: { id, viewCount } }));
};

interface UseAppNoticesOptions {
  dashboard?: string;
  autoRefreshInterval?: number;
}

interface UseAppNoticesReturn {
  notices: SystemNotice[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

export const useAppNotices = ({
  dashboard,
  autoRefreshInterval = 30000,
}: UseAppNoticesOptions = {}): UseAppNoticesReturn => {
  const [notices, setNotices] = useState<SystemNotice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchNotices = useCallback(async () => {
    try {
      setError(null);
      const data = await appNoticesService.getActiveNotices(dashboard);
      setNotices(data);
    } catch (err) {
      console.error('[AppNoticeTicker] Error:', err);
      setError('Erro ao carregar avisos do app');
    } finally {
      setLoading(false);
    }
  }, [dashboard]);

  useEffect(() => {
    fetchNotices();

    const interval = setInterval(fetchNotices, autoRefreshInterval);
    const onNoticesChanged = () => fetchNotices();
    window.addEventListener(NOTICES_CHANGED_EVENT, onNoticesChanged);

    return () => {
      clearInterval(interval);
      window.removeEventListener(NOTICES_CHANGED_EVENT, onNoticesChanged);
    };
  }, [fetchNotices, autoRefreshInterval]);

  return {
    notices,
    loading,
    error,
    refresh: fetchNotices,
  };
};

interface UseAppNoticesAdminReturn {
  notices: SystemNotice[];
  total: number;
  loading: boolean;
  /** Há busca em andamento, inclusive as que mantêm a lista atual em tela. */
  fetching: boolean;
  error: string | null;
  fetchNotices: (filters?: NoticeFilters) => Promise<void>;
  createNotice: (input: import('../types').CreateSystemNoticeInput) => Promise<SystemNotice>;
  updateNotice: (id: number, data: Partial<SystemNotice>) => Promise<SystemNotice>;
  deleteNotice: (id: number) => Promise<void>;
  toggleActive: (id: number, isActive: boolean) => Promise<void>;
}

export const useAppNoticesAdmin = (): UseAppNoticesAdminReturn => {
  const [notices, setNotices] = useState<SystemNotice[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [fetching, setFetching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Evita piscar a tela: `loading` só vale na primeira carga. Refetches
  // (toggle, criar/editar/excluir, busca e filtros) mantêm a lista atual
  // em tela enquanto os dados chegam.
  const initializedRef = useRef(false);
  // Últimos filtros aplicados — mutações recarregam com os mesmos filtros
  // (sem isso, ativar/desativar ou salvar descartava busca/categorias).
  const lastFiltersRef = useRef<NoticeFilters>({});
  // Só a busca mais recente vale: uma resposta atrasada não pode encolher a
  // lista depois de "Carregar mais" nem trazer o resultado do filtro anterior.
  const requestIdRef = useRef(0);

  const fetchNotices = useCallback(async (filters: NoticeFilters = {}) => {
    const requestId = ++requestIdRef.current;
    setFetching(true);
    try {
      lastFiltersRef.current = filters;
      if (!initializedRef.current) setLoading(true);
      setError(null);
      const result = await appNoticesService.listNotices(filters);
      if (requestId !== requestIdRef.current) return;
      setNotices(result.notices);
      setTotal(result.total);
      initializedRef.current = true;
    } catch (err) {
      console.error('Error fetching notices:', err);
      if (requestId === requestIdRef.current) setError('Erro ao carregar avisos');
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false);
        setFetching(false);
      }
    }
  }, []);

  const createNotice = useCallback(async (input: import('../types').CreateSystemNoticeInput) => {
    const notice = await appNoticesService.createNotice(input);
    await fetchNotices(lastFiltersRef.current);
    emitNoticesChanged();
    return notice;
  }, [fetchNotices]);

  const updateNotice = useCallback(async (id: number, data: Partial<SystemNotice>) => {
    const notice = await appNoticesService.updateNotice(id, data);
    await fetchNotices(lastFiltersRef.current);
    emitNoticesChanged();
    return notice;
  }, [fetchNotices]);

  const deleteNotice = useCallback(async (id: number) => {
    await appNoticesService.deleteNotice(id);
    await fetchNotices(lastFiltersRef.current);
    emitNoticesChanged();
  }, [fetchNotices]);

  const toggleActive = useCallback(async (id: number, isActive: boolean) => {
    await appNoticesService.toggleNoticeActive(id, isActive);
    await fetchNotices(lastFiltersRef.current);
    emitNoticesChanged();
  }, [fetchNotices]);

  useEffect(() => {
    fetchNotices();
  }, [fetchNotices]);

  useEffect(() => {
    const onNoticeViewed = (event: Event) => {
      const { id, viewCount } = (event as CustomEvent<{ id: number; viewCount: number }>).detail;
      setNotices((current) => current.map((notice) => (notice.id === id ? { ...notice, viewCount } : notice)));
    };
    window.addEventListener(NOTICE_VIEWED_EVENT, onNoticeViewed);
    return () => window.removeEventListener(NOTICE_VIEWED_EVENT, onNoticeViewed);
  }, []);

  return {
    notices,
    total,
    loading,
    fetching,
    error,
    fetchNotices,
    createNotice,
    updateNotice,
    deleteNotice,
    toggleActive,
  };
};
