import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useDraggableScroll } from '../../hooks/useDraggableScroll';
import { Vehicle } from '../../types';
import { dataService } from '../../services/dataService';
import { usePermissions } from '../../contexts/PermissionsContext';
import { useAuth } from '../../contexts/AuthContext';
import { AccessDenied } from '../../components/permissions/AccessDenied';
import { SearchInput } from '../../components/ui/SearchInput';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { Loading } from '../../components/ui/Loading';
import { Modal } from '../../components/ui/Modal';
import { ConfirmDeleteModal } from '../../components/ui/ConfirmDeleteModal';
import { CompanyAvatar } from '../../components/ui/CompanyAvatar';
import { VehicleForm, VehicleFormInput } from './VehicleForm';
import { toast } from 'sonner';

interface VehicleListProps {
    onNavigate?: (screen: string) => void;
    selectedCompanyId?: string | null;
    onCompanySelect?: (id: string | null) => void;
    /** Lista só os veículos desta empresa, sem o filtro por empresa (aba da tela da empresa). */
    companyId?: string;
}

interface CompanyBrief {
    companyName?: string;
    companyLogoUrl?: string;
}

export const VehicleList: React.FC<VehicleListProps> = ({
    onNavigate,
    selectedCompanyId: externalCompanyId,
    onCompanySelect,
    companyId: fixedCompanyId,
}) => {
    const { canView, loading: permissionsLoading } = usePermissions();
    const { currentUser } = useAuth();
    // Empresa padrão de um veículo novo.
    const companyId = fixedCompanyId ?? currentUser?.companyId;
    const [vehicles, setVehicles] = useState<Vehicle[]>([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');
    const [isFormOpen, setIsFormOpen] = useState(false);
    const [editing, setEditing] = useState<Vehicle | null>(null);
    const [deleting, setDeleting] = useState<Vehicle | null>(null);
    const [isDeleting, setIsDeleting] = useState(false);
    const [companies, setCompanies] = useState<Record<string, CompanyBrief>>({});
    const companiesScroll = useDraggableScroll();

    // Usa o filtro externo (compartilhado entre abas) ou gerencia localmente
    const [internalCompanyId, setInternalCompanyId] = useState<string | null>(null);
    const selectedCompanyId = externalCompanyId !== undefined ? externalCompanyId : internalCompanyId;
    const activeCompanyId = fixedCompanyId ?? selectedCompanyId;
    const hasFilters = !!(search || (!fixedCompanyId && selectedCompanyId));
    const setSelectedCompanyId = (id: string | null) => {
        onCompanySelect ? onCompanySelect(id) : setInternalCompanyId(id);
    };

    const loadVehicles = useCallback(async () => {
        setLoading(true);
        try {
            const data = await dataService.getVehicles();
            setVehicles(data);
            // Avatar: company de cada veículo (vehicles.company_id)
            dataService.getVehiclesCompaniesInfo(data.map(v => v.id))
                .then(infos => {
                    const map: Record<string, CompanyBrief> = {};
                    infos.forEach(info => {
                        if (info.companyId) {
                            map[info.companyId] = {
                                companyName: info.companyName,
                                companyLogoUrl: info.companyLogoUrl
                            };
                        }
                    });
                    setCompanies(map);
                })
                .catch(err => console.error('Error loading vehicle companies', err));
        } catch (error) {
            console.error('Error loading vehicles', error);
            toast.error('Erro ao carregar os veículos');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadVehicles();
    }, [loadVehicles]);

    const handleSave = async (input: VehicleFormInput) => {
        try {
            await dataService.saveVehicle(input, companyId);
            toast.success(input.id ? 'Veículo atualizado!' : 'Veículo criado!');
            setIsFormOpen(false);
            setEditing(null);
            await loadVehicles();
        } catch (error) {
            console.error('Error saving vehicle', error);
            toast.error('Erro ao salvar o veículo');
            throw error;
        }
    };

    const handleDelete = async () => {
        if (!deleting) return;
        setIsDeleting(true);
        try {
            await dataService.deleteVehicle(deleting.id);
            toast.success('Veículo excluído!');
            setDeleting(null);
            await loadVehicles();
        } catch (error) {
            console.error('Error deleting vehicle', error);
            toast.error('Erro ao excluir o veículo');
        } finally {
            setIsDeleting(false);
        }
    };

    // Compute companies list with count from vehicles
    const companiesWithCount = useMemo(() => {
        const map = new Map<string, { id: string; name: string; logoUrl?: string; count: number }>();
        let withoutCompanyCount = 0;
        for (const v of vehicles) {
            if (v.companyId && companies[v.companyId]) {
                const comp = companies[v.companyId];
                const existing = map.get(v.companyId);
                if (existing) existing.count += 1;
                else map.set(v.companyId, { id: v.companyId, name: comp.companyName || 'Empresa', logoUrl: comp.companyLogoUrl, count: 1 });
            } else {
                withoutCompanyCount += 1;
            }
        }
        const list = Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
        if (withoutCompanyCount > 0) list.push({ id: 'none', name: 'Sem Empresa', logoUrl: undefined, count: withoutCompanyCount });
        return list;
    }, [vehicles, companies]);

    const filtered = vehicles.filter(v => {
        const term = search.trim().toLowerCase();
        const matchSearch = !term
            || v.description.toLowerCase().includes(term)
            || v.plates.toLowerCase().includes(term);
        if (!matchSearch) return false;
        if (activeCompanyId) {
            if (activeCompanyId === 'none') {
                if (v.companyId && companies[v.companyId]) return false;
            } else {
                if (v.companyId !== activeCompanyId) return false;
            }
        }
        return true;
    });

    if (permissionsLoading) {
        return <div className="p-8"><Loading /></div>;
    }

    if (!canView('dashboard_vehicles_crud')) {
        return (
            <AccessDenied
                onBack={() => onNavigate?.('dashboard')}
                message="Você não tem permissão para acessar os veículos."
            />
        );
    }

    if (loading) {
        return <div className="p-8"><Loading /></div>;
    }

    return (
        <div className="flex flex-col">
            {/* ── Barra de filtro por empresa ── */}
            {!fixedCompanyId && companiesWithCount.length > 0 && (
                <div className="px-4 pt-3 border-b border-slate-100 dark:border-slate-800 bg-background-light dark:bg-background-dark">
                    <div
                        ref={companiesScroll.ref}
                        onMouseDown={companiesScroll.onMouseDown}
                        onTouchStart={companiesScroll.onTouchStart}
                        onClickCapture={companiesScroll.onClickCapture}
                        className="flex items-center gap-3 overflow-x-auto no-scrollbar pt-1.5 pb-2.5 px-3 cursor-grab active:cursor-grabbing touch-auto select-none"
                    >
                        {/* Todas */}
                        <button
                            type="button"
                            onClick={() => setSelectedCompanyId(null)}
                            className={`flex flex-col items-center shrink-0 group focus:outline-none transition-all p-1 ${
                                selectedCompanyId === null ? 'opacity-100' : 'opacity-70 hover:opacity-100'
                            }`}
                            title={`Todas as empresas (${vehicles.length} veículos)`}
                        >
                            <div
                                className={`relative w-[55px] h-[55px] rounded-[14px] flex items-center justify-center transition-all ${
                                    selectedCompanyId === null
                                        ? 'bg-primary text-white shadow-md ring-2 ring-primary ring-offset-2 dark:ring-offset-slate-900'
                                        : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:border-primary/50'
                                }`}
                            >
                                <span className="material-symbols-outlined text-[26px]">domain</span>
                                <span className="absolute -top-1.5 -right-2 min-w-[22px] h-[22px] px-1.5 rounded-full bg-orange-500 text-black text-[11px] font-black flex items-center justify-center shadow-md border-2 border-white dark:border-slate-900">
                                    {vehicles.length}
                                </span>
                            </div>
                            <span
                                className={`text-[10px] font-bold text-center leading-tight truncate max-w-[62px] mt-1.5 transition-colors ${
                                    selectedCompanyId === null
                                        ? 'text-primary dark:text-primary font-black'
                                        : 'text-slate-600 dark:text-slate-400 group-hover:text-slate-900 dark:group-hover:text-white'
                                }`}
                            >
                                Todas
                            </span>
                        </button>

                        {companiesWithCount.map(comp => {
                            const isSelected = selectedCompanyId === comp.id;
                            return (
                                <button
                                    key={comp.id}
                                    type="button"
                                    onClick={() => setSelectedCompanyId(isSelected ? null : comp.id)}
                                    className={`flex flex-col items-center shrink-0 group focus:outline-none transition-all p-1 ${
                                        isSelected
                                            ? 'opacity-100'
                                            : selectedCompanyId !== null
                                            ? 'opacity-50 hover:opacity-90'
                                            : 'opacity-85 hover:opacity-100'
                                    }`}
                                    title={`${comp.name} (${comp.count} ${comp.count === 1 ? 'veículo' : 'veículos'})`}
                                >
                                    <div
                                        className={`relative rounded-[14px] transition-all ${
                                            isSelected
                                                ? 'ring-2 ring-primary ring-offset-2 dark:ring-offset-slate-900 shadow-md'
                                                : 'hover:ring-1 hover:ring-slate-300 dark:hover:ring-slate-600'
                                        }`}
                                    >
                                        {comp.id === 'none' ? (
                                            <div className="w-[55px] h-[55px] rounded-[14px] bg-slate-100 dark:bg-slate-800 text-slate-500 flex items-center justify-center border border-slate-200 dark:border-slate-700">
                                                <span className="material-symbols-outlined text-[26px]">help_outline</span>
                                            </div>
                                        ) : (
                                            <CompanyAvatar
                                                src={comp.logoUrl}
                                                name={comp.name}
                                                className="w-[55px]! h-[55px]! rounded-[14px]! shadow-xs"
                                            />
                                        )}
                                        <span className="absolute -top-1.5 -right-2 min-w-[22px] h-[22px] px-1.5 rounded-full bg-orange-500 text-black text-[11px] font-black flex items-center justify-center shadow-md border-2 border-white dark:border-slate-900">
                                            {comp.count}
                                        </span>
                                    </div>
                                    <span
                                        className={`text-[10px] font-bold text-center leading-tight truncate max-w-[62px] mt-1.5 transition-colors ${
                                            isSelected
                                                ? 'text-primary dark:text-primary font-black'
                                                : 'text-slate-600 dark:text-slate-400 group-hover:text-slate-900 dark:group-hover:text-white'
                                        }`}
                                    >
                                        {comp.name}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </div>
            )}

            <div className="px-4 py-3 sticky top-0 z-10 bg-background-light dark:bg-background-dark">
                <div className="flex items-center gap-2">
                    <div className="flex-1">
                        <SearchInput
                            placeholder="Buscar por veículo ou placa..."
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            onClear={() => setSearch('')}
                        />
                    </div>
                    <button
                        onClick={() => { setEditing(null); setIsFormOpen(true); }}
                        className="flex items-center justify-center h-12 w-12 bg-primary text-white rounded-xl hover:bg-primary-dark transition-colors shadow-sm"
                        title="Novo Veículo"
                    >
                        <span className="material-symbols-outlined">add</span>
                    </button>
                </div>
            </div>

            <div className="px-4 pb-32 overflow-y-auto no-scrollbar">
                {filtered.length === 0 ? (
                    <div className="text-center py-20 text-slate-400">
                        {hasFilters
                            ? 'Nenhum veículo encontrado para os filtros selecionados'
                            : 'Nenhum veículo cadastrado'}
                        {hasFilters && (
                            <button
                                onClick={() => { setSearch(''); setSelectedCompanyId(null); }}
                                className="block mx-auto mt-3 text-xs font-semibold text-primary hover:underline"
                            >
                                Limpar filtros
                            </button>
                        )}
                    </div>
                ) : (
                    filtered.map(vehicle => (
                        <div
                            key={vehicle.id}
                            className="bg-white dark:bg-card-dark rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm mb-3 p-4"
                        >
                            <div className="flex items-start gap-3">
                                <div className="w-10 h-10 rounded-xl bg-indigo-500/10 flex items-center justify-center shrink-0">
                                    <span className="material-symbols-outlined text-[20px] text-indigo-500">
                                        directions_car
                                    </span>
                                </div>

                                <div className="flex-1 min-w-0">
                                    <div className="flex items-center justify-between gap-2">
                                        <h3 className="font-bold text-slate-900 dark:text-white truncate">
                                            {vehicle.description || `Veículo #${vehicle.id}`}
                                        </h3>
                                        <StatusBadge status={vehicle.isAvailable ? 'active' : 'inactive'} size="sm" />
                                    </div>
                                    <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                                        {vehicle.plates || '---'}
                                    </p>
                                </div>

                                {/* Avatar da company DO VEÍCULO (vehicles.company_id) */}
                                {!fixedCompanyId && vehicle.companyId && companies[vehicle.companyId] && (
                                    <CompanyAvatar
                                        src={companies[vehicle.companyId].companyLogoUrl}
                                        name={companies[vehicle.companyId].companyName || 'Siges'}
                                        size="sm"
                                        className="shrink-0 shadow-sm"
                                    />
                                )}

                                <div className="flex items-center gap-1 shrink-0">
                                    <button
                                        onClick={() => { setEditing(vehicle); setIsFormOpen(true); }}
                                        className="p-2 rounded-lg text-slate-400 hover:text-primary hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                                        title="Editar"
                                    >
                                        <span className="material-symbols-outlined text-[20px]">edit</span>
                                    </button>
                                    <button
                                        onClick={() => setDeleting(vehicle)}
                                        className="p-2 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
                                        title="Excluir"
                                    >
                                        <span className="material-symbols-outlined text-[20px]">delete</span>
                                    </button>
                                </div>
                            </div>
                        </div>
                    ))
                )}
            </div>

            <Modal
                isOpen={isFormOpen}
                onClose={() => { setIsFormOpen(false); setEditing(null); }}
                title={editing ? 'Editar Veículo' : 'Novo Veículo'}
                maxWidth="md"
            >
                <VehicleForm
                    initial={editing}
                    defaultCompanyId={companyId}
                    onSave={handleSave}
                    onCancel={() => { setIsFormOpen(false); setEditing(null); }}
                />
            </Modal>

            <ConfirmDeleteModal
                isOpen={!!deleting}
                onClose={() => setDeleting(null)}
                onConfirm={handleDelete}
                title="Excluir Veículo"
                description={`Deseja realmente excluir o veículo "${deleting?.description || deleting?.plates}"? Ele ficará indisponível para novas visitas e contratos.`}
                isLoading={isDeleting}
            />
        </div>
    );
};
