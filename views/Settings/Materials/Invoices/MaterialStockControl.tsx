import React, { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { dataService } from '../../../../services/dataService';

/**
 * Descobre se o material já teve entrada por nota (aí o saldo deixa de ser
 * editável e há extrato para mostrar). Não desenha nada.
 */
export const MaterialStockControl: React.FC<{ materialId: string; onChange(controlled: boolean): void }> = ({ materialId, onChange }) => {
    const { data } = useQuery({ queryKey: ['materialStatement', materialId], queryFn: () => dataService.getMaterialStatement(materialId) });
    const controlled = !!data?.some(e => e.kind === 'entry');
    useEffect(() => { onChange(controlled); }, [controlled, onChange]);
    return null;
};
