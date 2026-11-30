import React, { useState, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AssetTagSubLocation } from '../../../../types';
import { dataService } from '../../../../services/dataService';
import { SearchInput } from '../../../../components/ui/SearchInput';
import { StatusBadge } from '../../../../components/ui/StatusBadge';
import { IconButton } from '../../../../components/ui/IconButton';

interface AssetTagSubLocationsListProps {
    onSelect: (item: AssetTagSubLocation) => void;
    onAdd: () => void;
}

type StatusFilter = 'all' | 'active' | 'inactive';

const STATUS_FILTERS: { id: StatusFilter; label: string }[] = [
    { id: 'all', label: 'Todos' },
    { id: 'active', label: 'Ativos' },
    { id: 'inactive', label: 'Inativos' },
];

export const AssetTagSubLocationsList: React.FC<AssetTagSubLocationsListProps> = ({ onSelect, onAdd }) => {
    const [search, setSearch] = useState('');
    const [debouncedSearch, setDebouncedSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
    const queryClient = useQueryClient();

    useEffect(() => {
        const timer = setTimeout(() => setDebouncedSearch(search), 500);
        return () => clearTimeout(timer);
    }, [search]);

    const { data: items = [], isPending, isError } = useQuery({
        queryKey: ['asset-tag-sub-locations', statusFilter, debouncedSearch],
        queryFn: () => dataService.getAssetTagSubLocations(statusFilter, debouncedSearch),
        refetchOnMount: 'always',
    });

    const toggleStatus = async (item: AssetTagSubLocation) => {
        try {
            await dataService.updateAssetTagSubLocation(item.id, { isAvailable: !item.isAvailable });
            await queryClient.invalidateQueries({ queryKey: ['asset-tag-sub-locations'] });
        } catch (error) {
            console.error('Error updating status:', error);
            toast.error('Erro ao alterar a situação');
        }
    };

    return (
        <div className="flex flex-col h-full bg-background-light dark:bg-background-dark">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 space-y-4">
                <div className="flex gap-3">
                    <div className="flex-1">
                        <SearchInput value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar localizações..." />
                    </div>
                    <IconButton icon="add" variant="primary" size="lg" onClick={onAdd} title="Nova Localização" />
                </div>

                <div className="flex gap-2 overflow-x-auto no-scrollbar">
                    {STATUS_FILTERS.map(filter => (
                        <button
                            key={filter.id}
                            onClick={() => setStatusFilter(filter.id)}
                            className={`px-5 py-2.5 rounded-xl text-sm font-bold transition-all whitespace-nowrap ${statusFilter === filter.id
                                ? 'bg-primary text-white shadow-lg shadow-primary/20 scale-105'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
                                }`}
                        >
                            {filter.label}
                        </button>
                    ))}
                </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 pb-32 space-y-3 no-scrollbar">
                {isPending && <div className="p-8 text-center text-slate-500">Carregando localizações...</div>}
                {isError && <div className="p-8 text-center text-red-500">Erro ao carregar dados. Verifique sua conexão.</div>}

                {items.map(item => (
                    <div
                        key={item.id}
                        onClick={() => onSelect(item)}
                        className="bg-white dark:bg-surface-dark rounded-xl p-4 border border-slate-200 dark:border-slate-800 hover:border-primary dark:hover:border-primary transition-colors cursor-pointer flex items-center justify-between gap-4"
                    >
                        <div className="flex-1 min-w-0 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                                <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">{item.code}</span>
                                <h3 className="font-bold text-slate-900 dark:text-white truncate">{item.description}</h3>
                            </div>
                            <div onClick={(e) => { e.stopPropagation(); void toggleStatus(item); }} className="cursor-pointer">
                                <StatusBadge status={item.isAvailable ? 'active' : 'inactive'} size="sm" />
                            </div>
                        </div>
                        <span className="material-symbols-outlined text-slate-400 dark:text-slate-600">chevron_right</span>
                    </div>
                ))}

                {!isPending && !isError && items.length === 0 && (
                    <div className="text-center py-12 text-slate-500">
                        {debouncedSearch ? 'Nenhuma localização encontrada' : 'Nenhuma localização cadastrada'}
                    </div>
                )}
            </div>
        </div>
    );
};
