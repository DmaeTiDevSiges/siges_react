import React, { useState, useEffect } from 'react';
import { Material } from '../../../types';
import { dataService } from '../../../services/dataService';
import { usePermissions } from '../../../contexts/PermissionsContext';
import { useAuth } from '../../../contexts/AuthContext';
import { Loading } from '../../../components/ui/Loading';
import { TabsBar } from '../../../components/ui/TabsBar';
import { Select } from '../../../components/ui/Select';
import { Input } from '../../../components/ui/Input';
import { Modal } from '../../../components/ui/Modal';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { CompanyAvatar } from '../../../components/ui/CompanyAvatar';
import { toast } from 'sonner';
import { MaterialPurchasesTab } from './MaterialPurchasesTab';
import { MaterialStockControl } from './Invoices/MaterialStockControl';
import { MaterialStatementModal } from './Invoices/MaterialStatementModal';
import { MaterialAdjustModal } from './Invoices/MaterialAdjustModal';
import { useQueryClient } from '@tanstack/react-query';
import { MaterialPurchaseFormModal } from './MaterialPurchaseFormModal';

interface MaterialDetailsProps {
    material: Material;
    onEdit: () => void;
    onDelete?: () => void;
    onUpdate?: (material: Material) => void;
    defaultTab?: 'almoxarifados' | 'compras';
    /** Abre o relatório do ativo de uma visita (a partir do extrato). */
    onOpenVisitAsset?: (ovaId: string) => void;
    /** Empresa selecionada na busca: seu processo de compra vale no lugar do da empresa do material. */
    flowCompanyId?: string;
}

interface WarehouseStock {
    warehouse_id: string;
    warehouse_code: string;
    warehouse_description: string;
    warehouse_address?: string;
    quantity: number;
    min_stock: number;
    cost_avg: number;
}


const AdjustButton: React.FC<{ warehouse: string; onClick(): void }> = ({ warehouse, onClick }) => (
    <button type="button" onClick={onClick} title="Ajustar estoque" aria-label={`Ajustar estoque de ${warehouse}`}
        className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 dark:text-slate-500 hover:text-primary transition-colors">
        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">tune</span>
    </button>
);

// Separado: o useQueryClient só é preciso quando a janela abre.
const AdjustDialog: React.FC<{ material: Material; stock: WarehouseStock; onClose(): void; onSaved(): void }> = ({ material, stock, onClose, onSaved }) => {
    const queryClient = useQueryClient();
    return (
        <MaterialAdjustModal
            material={material}
            warehouse={{ id: String(stock.warehouse_id), description: stock.warehouse_description, quantity: stock.quantity }}
            onClose={onClose}
            onSaved={() => {
                ['materialLots', 'materialStatement', 'materialAdjustments'].forEach(key => queryClient.invalidateQueries({ queryKey: [key, material.id] }));
                onSaved();
            }}
        />
    );
};

export const MaterialDetails: React.FC<MaterialDetailsProps> = ({
    material,
    onEdit,
    onDelete,
    onUpdate,
    defaultTab = 'almoxarifados',
    onOpenVisitAsset,
    flowCompanyId
}) => {
    const { canCreate, canEdit, canDelete } = usePermissions();
    const [showMenu, setShowMenu] = useState(false);
    // Editar o estoque direto é só para usuários da empresa 1.
    const { currentUser } = useAuth();
    const canEditStock = String(currentUser?.companyId) === '1';
    // Compra direta não tem solicitações: a entrada é pela nota (dashboard de materiais).
    // Vale o processo da empresa selecionada na busca; sem ela, o da empresa do material.
    const [isDirect, setIsDirect] = useState(false);
    // Material de outra empresa é só consulta. Começa fechado até confirmar.
    const [isOwn, setIsOwn] = useState(false);
    const [company, setCompany] = useState<{ name: string; logoUrl?: string } | null>(null);
    useEffect(() => {
        let active = true;
        setCompany(null);
        setIsOwn(false);
        setIsDirect(false);
        const load = async () => {
            const { isOwn: own, providerCompanyId } = await dataService.getMaterialOwnership(material.id);
            if (!active) return;
            setIsOwn(own);
            // Logo em paralelo: não pode atrasar nem impedir o processo de compra.
            if (providerCompanyId) {
                Promise.resolve(dataService.getCompanyById?.(providerCompanyId))
                    .then(c => { if (active && c) setCompany({ name: c.name, logoUrl: c.logoName ? c.logoUrl : undefined }); })
                    .catch(() => undefined);
            }
            const flow = await dataService.getPurchaseFlow(flowCompanyId || providerCompanyId);
            if (active && flow === 'direct') { setIsDirect(true); setActiveTab('almoxarifados'); }
        };
        load().catch(() => undefined);
        return () => { active = false; };
    }, [material.id, flowCompanyId]);
    const [stocks, setStocks] = useState<WarehouseStock[]>([]);
    const [loadingStocks, setLoadingStocks] = useState(true);
    const [statuses, setStatuses] = useState<{ id: number; code: string; description: string }[]>([]);
    const [activeTab, setActiveTab] = useState<'almoxarifados' | 'compras'>(defaultTab);
    const [showPurchaseForm, setShowPurchaseForm] = useState(false);
    const [purchasesRefreshKey, setPurchasesRefreshKey] = useState(0);

    const [showAddModal, setShowAddModal] = useState(false);
    const [showEditModal, setShowEditModal] = useState(false);
    const [editingStock, setEditingStock] = useState<WarehouseStock | null>(null);
    const [warehouses, setWarehouses] = useState<{ id: string; code: string; description: string; address?: string }[]>([]);
    const [warehouseId, setWarehouseId] = useState('');
    // Texto: aceita fração sem perder o que está sendo digitado.
    const [quantityText, setQuantityText] = useState('0');
    const [minStockText, setMinStockText] = useState('0');
    const quantity = parseFloat(quantityText) || 0;
    const minStock = parseFloat(minStockText) || 0;
    // Material com entrada por nota: o saldo só muda por nota ou consumo.
    const [isControlled, setIsControlled] = useState(false);
    const [statementStock, setStatementStock] = useState<WarehouseStock | null>(null);
    const [adjustStock, setAdjustStock] = useState<WarehouseStock | null>(null);
    const [isSaving, setIsSaving] = useState(false);

    const canEditDelete = canEdit('materials_create_edit_delete') || canDelete('materials_create_edit_delete');

    const usedWarehouseIds = stocks.map(s => s.warehouse_id);
    const availableWarehouses = warehouses.filter(w => !usedWarehouseIds.includes(w.id));

    const loadStocks = async () => {
        try {
            setLoadingStocks(true);
            const data = await dataService.getWarehouseMaterials(material.id);
            setStocks(data);
        } catch {
            setStocks([]);
        } finally {
            setLoadingStocks(false);
        }
    };

    useEffect(() => {
        loadStocks();
        dataService.getMaterialsStatuses().then(setStatuses).catch(() => setStatuses([]));
    }, [material.id]);

    useEffect(() => {
        setActiveTab(defaultTab);
    }, [defaultTab]);

    const handleOpenAddModal = async () => {
        try {
            const wh = await dataService.getWarehouses();
            setWarehouses(wh);
        } catch {
            setWarehouses([]);
        }
        setWarehouseId('');
        setQuantityText('0');
        setMinStockText('0');
        setShowAddModal(true);
    };

    const handleSaveStock = async () => {
        if (!warehouseId) {
            toast.error('Selecione um almoxarifado');
            return;
        }
        try {
            setIsSaving(true);
            await dataService.createWarehouseMaterial({
                warehouseId,
                materialId: material.id,
                quantity: isControlled ? 0 : quantity,
                minStock
            });
            toast.success('Estoque cadastrado com sucesso!');
            setShowAddModal(false);
            onUpdate?.(material);
            await loadStocks();
        } catch (err) {
            console.error(err);
            toast.error('Erro ao cadastrar estoque');
        } finally {
            setIsSaving(false);
        }
    };

    const handleOpenEditModal = (stock: WarehouseStock) => {
        setEditingStock(stock);
        setQuantityText(String(stock.quantity));
        setMinStockText(String(stock.min_stock));
        setShowEditModal(true);
    };

    const handleUpdateStock = async () => {
        if (!editingStock) return;
        try {
            setIsSaving(true);
            await dataService.updateWarehouseMaterial(editingStock.warehouse_id, material.id, {
                ...(!isControlled && { quantity }),
                minStock
            });
            toast.success('Estoque atualizado com sucesso!');
            setShowEditModal(false);
            setEditingStock(null);
            onUpdate?.(material);
            await loadStocks();
        } catch (err) {
            console.error(err);
            toast.error('Erro ao atualizar estoque');
        } finally {
            setIsSaving(false);
        }
    };

    const statusLabel = material.statusDescription || statuses.find(s => s.id === material.statusId)?.description || (material.isAvailable ? 'Ativo' : 'Inativo');

    return (
        <div className="flex flex-col">
            <div className="flex items-start gap-3 px-4 pt-6">
                {company && <CompanyAvatar src={company.logoUrl} name={company.name} size="md" />}
                <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between">
                <h1 className="text-slate-900 dark:text-white text-[22px] font-bold tracking-tight truncate pr-4 flex-1 min-w-0">
                    {material.description}
                </h1>

                <span className={`shrink-0 ${isOwn && canEditDelete ? 'mr-2' : ''}`}>
                    <StatusBadge
                        status={statusLabel.toLowerCase().includes('ativo') && !statusLabel.toLowerCase().includes('inativo') ? 'active' : 'inactive'}
                        label={statusLabel}
                        size="sm"
                    />
                </span>

                {isOwn && canEditDelete && (
                    <div className="relative shrink-0">
                        <button aria-label="Mais opções"
                            onClick={() => setShowMenu(!showMenu)}
                            className="p-2 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400"
                        >
                            <span className="material-symbols-outlined">more_vert</span>
                        </button>

                        {showMenu && (
                            <>
                                <div className="fixed inset-0 z-10" onClick={() => setShowMenu(false)} />
                                <div className="absolute right-0 mt-2 w-48 bg-white dark:bg-card-dark rounded-xl shadow-lg border border-slate-100 dark:border-slate-700 z-20 py-1">
                                    {canEdit('materials_create_edit_delete') && (
                                        <button
                                            onClick={() => { setShowMenu(false); onEdit(); }}
                                            className="w-full text-left px-4 py-2 text-sm text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2"
                                        >
                                            <span className="material-symbols-outlined text-[18px]">edit</span>
                                            Editar
                                        </button>
                                    )}
                                </div>
                            </>
                        )}
                    </div>
                )}
            </div>

                <p className="-mt-1 text-slate-500 dark:text-slate-400 text-sm font-bold tracking-wider uppercase">
                    {[material.code, material.unit].filter(Boolean).join(' - ')}
                </p>
                </div>
            </div>

            <div className="px-4 pb-4">
                <div className="mt-4">
                    <div className="bg-white dark:bg-card-dark rounded-xl p-3 border border-slate-100 dark:border-slate-800">
                        <p className="text-[11px] text-slate-400 dark:text-slate-500 uppercase font-bold mb-1">Preço Unitário</p>
                        <p className="text-sm font-bold text-slate-900 dark:text-white">
                            {material.priceUnit > 0 ? material.priceUnit.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : '—'}
                        </p>
                    </div>
                </div>
            </div>

            <div className="px-4 mt-2">
                <div className="flex items-center justify-between mb-4">
                    <TabsBar
                        tabs={[
                            { id: 'almoxarifados', label: 'Almoxarifados' },
                            ...(isDirect ? [] : [{ id: 'compras', label: 'Compras' }])
                        ]}
                        activeTab={activeTab}
                        onTabChange={(id) => setActiveTab(id as 'almoxarifados' | 'compras')}
                    />
                    {activeTab === 'almoxarifados' && isOwn && canCreate('warehouses_create_edit_delete') && (
                        <button
                            onClick={handleOpenAddModal}
                            className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-primary text-white text-xs font-bold shadow-md shadow-primary/20 hover:opacity-90 active:scale-95 transition-all"
                        >
                            <span className="material-symbols-outlined text-sm">add</span>
                            Almoxarifado
                        </button>
                    )}
                    {activeTab === 'compras' && !isDirect && isOwn && canCreate('materials_purchases_create') && (
                        <button
                            onClick={() => setShowPurchaseForm(true)}
                            className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-primary text-white text-xs font-bold shadow-md shadow-primary/20 hover:opacity-90 active:scale-95 transition-all"
                        >
                            <span className="material-symbols-outlined text-sm">add</span>
                            Compra
                        </button>
                    )}
                </div>

                {activeTab === 'almoxarifados' && (
                    <>
                        {loadingStocks && <Loading />}

                        {!loadingStocks && stocks.length === 0 && (
                            <div className="text-center py-8 text-slate-400">
                                <span className="material-symbols-outlined text-4xl mb-2 block">inventory_2</span>
                                <p className="text-sm mb-3">Nenhum estoque registrado</p>
                                {isOwn && canCreate('warehouses_create_edit_delete') && (
                                    <button
                                        onClick={handleOpenAddModal}
                                        className="inline-flex items-center gap-1 px-4 py-2 rounded-xl bg-primary text-white text-sm font-bold shadow-md shadow-primary/20 hover:opacity-90 active:scale-95 transition-all"
                                    >
                                        <span className="material-symbols-outlined text-base">add</span>
                                        Cadastrar no almoxarifado
                                    </button>
                                )}
                            </div>
                        )}

                        {!loadingStocks && stocks.map((s) => (
                            <div
                                key={s.warehouse_id}
                                className="bg-white dark:bg-card-dark rounded-xl p-4 border border-slate-100 dark:border-slate-800 mb-2"
                            >
                                <div className="grid grid-cols-[1fr_auto_auto] items-center gap-x-4 gap-y-0.5">
                                    {/* Linha 1 */}
                                    <p className="text-sm font-bold text-slate-900 dark:text-white truncate min-w-0">
                                        {s.warehouse_description}
                                    </p>
                                    
                                    <p className={`text-lg font-black leading-tight text-right ${s.quantity < s.min_stock ? 'text-red-500' : 'text-primary'}`}>
                                        {s.quantity}
                                    </p>
                                    
                                    {/* Ícones (ocupam as duas linhas verticalmente) */}
                                    <div className={`row-span-2 flex items-center justify-center gap-1 h-full ${isControlled || (canEditStock && isOwn && canEdit('materials_create_edit_delete')) ? 'pl-3 ml-2 border-l border-slate-100 dark:border-slate-800' : '-ml-4'}`}>
                                        {isControlled && isOwn && canCreate('materials_adjustments') && (
                                            <AdjustButton warehouse={s.warehouse_description} onClick={() => setAdjustStock(s)} />
                                        )}
                                        {isControlled && (
                                            <button
                                                type="button"
                                                onClick={() => setStatementStock(s)}
                                                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 dark:text-slate-500 hover:text-primary transition-colors"
                                                title="Extrato"
                                                aria-label={`Ver extrato de ${s.warehouse_description}`}
                                            >
                                                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">receipt_long</span>
                                            </button>
                                        )}
                                        {canEditStock && isOwn && canEdit('materials_create_edit_delete') && (
                                            <button
                                                onClick={() => handleOpenEditModal(s)}
                                                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 dark:text-slate-500 hover:text-primary transition-colors"
                                                title="Editar estoque"
                                            >
                                                <span className="material-symbols-outlined text-[18px]">edit</span>
                                            </button>
                                        )}
                                    </div>

                                    {/* Linha 2 */}
                                    <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate min-w-0">
                                        {s.warehouse_address || '\u00A0'}
                                    </p>

                                    <span className="text-[11px] text-slate-500 dark:text-slate-400 text-right">
                                        Mín: <strong>{s.min_stock}</strong>
                                    </span>
                                </div>
                            </div>
                        ))}
                    </>
                )}

                {activeTab === 'almoxarifados' && isDirect && (
                    <MaterialStockControl materialId={material.id} onChange={setIsControlled} />
                )}

                {activeTab === 'compras' && !isDirect && (
                    <MaterialPurchasesTab material={material} onAddPurchase={isOwn ? () => setShowPurchaseForm(true) : undefined} refreshKey={purchasesRefreshKey} />
                )}
            </div>

            <Modal
                isOpen={showAddModal}
                onClose={() => setShowAddModal(false)}
                onConfirm={availableWarehouses.length > 0 ? handleSaveStock : undefined}
                title={availableWarehouses.length === 0 ? 'Adicionar no Almoxarifado' : 'Adicionar Estoque'}
                confirmLabel={isSaving ? 'Salvando...' : 'Salvar'}
                cancelLabel={availableWarehouses.length === 0 ? 'Fechar' : 'Cancelar'}
                type="info"
                maxWidth="sm"
                confirmLoading={isSaving}
                hideCancelButton={availableWarehouses.length === 0}
            >
                {availableWarehouses.length === 0 ? (
                    <div className="text-center py-6 text-slate-400">
                        <span className="material-symbols-outlined text-5xl mb-3 block">warehouse</span>
                        <p className="text-sm font-bold text-slate-700 dark:text-slate-300 mb-1">Nenhum almoxarifado disponível</p>
                        <p className="text-xs">Todos os almoxarifados já possuem estoque deste material ou não existem almoxarifados cadastrados para sua empresa.</p>
                    </div>
                ) : (
                    <div className="space-y-4">
                        <Select
                            label="Almoxarifado"
                            value={warehouseId}
                            onChange={(e) => setWarehouseId(e.target.value)}
                            required
                        >
                            <option value="">Selecione o almoxarifado</option>
                            {availableWarehouses.map(w => (
                                <option key={w.id} value={w.id}>{w.description}</option>
                            ))}
                        </Select>

                        <Input
                            label="Quantidade Inicial"
                            disabled={isControlled}
                            type="number"
                            step="any"
                            placeholder="0"
                            value={quantityText}
                            onChange={(e) => setQuantityText(e.target.value)}
                        />

                        <Input
                            label="Estoque Mínimo"
                            type="number"
                            step="any"
                            placeholder="0"
                            value={minStockText}
                            onChange={(e) => setMinStockText(e.target.value)}
                        />
                    </div>
                )}
            </Modal>

            <Modal
                isOpen={showEditModal}
                onClose={() => { setShowEditModal(false); setEditingStock(null); }}
                onConfirm={handleUpdateStock}
                title="Editar Estoque"
                confirmLabel={isSaving ? 'Salvando...' : 'Salvar'}
                cancelLabel="Cancelar"
                type="info"
                maxWidth="sm"
                confirmLoading={isSaving}
            >
                {editingStock && (
                    <div className="space-y-4">
                        <div className="bg-slate-50 dark:bg-slate-800 rounded-lg p-3">
                            <p className="text-xs text-slate-500 dark:text-slate-400 mb-1">Almoxarifado</p>
                            <p className="text-sm font-bold text-slate-900 dark:text-white">{editingStock.warehouse_description}</p>
                        </div>

                        <Input
                            label="Quantidade"
                            disabled={isControlled}
                            type="number"
                            step="any"
                            placeholder="0"
                            value={quantityText}
                            onChange={(e) => setQuantityText(e.target.value)}
                        />

                        <Input
                            label="Estoque Mínimo"
                            type="number"
                            step="any"
                            placeholder="0"
                            value={minStockText}
                            onChange={(e) => setMinStockText(e.target.value)}
                        />
                    </div>
                )}
            </Modal>

            {adjustStock && (
                <AdjustDialog
                    material={material}
                    stock={adjustStock}
                    onClose={() => setAdjustStock(null)}
                    onSaved={() => { setAdjustStock(null); onUpdate?.(material); loadStocks(); }}
                />
            )}

            {statementStock && (
                <MaterialStatementModal
                    material={material}
                    warehouse={{ id: String(statementStock.warehouse_id), description: statementStock.warehouse_description, quantity: statementStock.quantity }}
                    onClose={() => setStatementStock(null)}
                    onOpenVisitAsset={onOpenVisitAsset && ((ovaId) => { setStatementStock(null); onOpenVisitAsset(ovaId); })}
                />
            )}

            <MaterialPurchaseFormModal
                isOpen={showPurchaseForm}
                onClose={() => setShowPurchaseForm(false)}
                material={material}
                onCreated={() => setPurchasesRefreshKey(k => k + 1)}
                warehouseOptions={stocks.map(s => ({
                    id: s.warehouse_id,
                    code: s.warehouse_code,
                    description: s.warehouse_description
                }))}
            />
        </div>
    );
};
