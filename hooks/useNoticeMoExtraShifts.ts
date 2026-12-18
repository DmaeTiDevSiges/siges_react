import React from 'react';
import { useQuery } from '@tanstack/react-query';

import { SystemNotice } from '../types';
import { dataService } from '../services/dataService';
import { buildNoticeMoExtraShifts, NoticeMoExtraShift } from '../utils/appNoticeMoExtra';

/** Escalas de MO Extra do aviso (só busca com `enabled`). */
export const useNoticeMoExtraShifts = (
  notice: Pick<SystemNotice, 'id' | 'systemParentIds'>,
  enabled: boolean
): { shifts: NoticeMoExtraShift[]; isLoading: boolean } => {
  const { data, isLoading } = useQuery({
    queryKey: ['app-notices-workers', 'shifts', notice.id],
    queryFn: async () => {
      const [periods, workers] = await Promise.all([
        dataService.getNoticeWorkerPeriods(notice.id),
        dataService.getNoticeWorkers(notice.id, undefined, undefined),
      ]);
      return { periods, workers };
    },
    enabled: enabled && !!notice.id,
  });

  const shifts = React.useMemo(
    () => (data ? buildNoticeMoExtraShifts(data.periods, data.workers, notice.systemParentIds) : []),
    [data, notice.systemParentIds]
  );

  return { shifts, isLoading: enabled && isLoading };
};
