import React, { useState, useEffect } from 'react';
import { Unit, Asset, OrderVisitAssetView } from '../../../../types';
import { StatusBadge } from '../../../../components/ui/StatusBadge';
import { Avatar } from '../../../../components/ui/Avatar';
import { Marker } from '../../../../components/ui/Marker';
import { UnitCardDetail } from '../../../../components/units/UnitCardDetail';import { dataService } from '../../../../services/dataService';
import { supabase } from '../../../../services/core/supabase';
import { usePermissions } from '../../../../contexts/PermissionsContext';
import { useUnitEditScope } from '../../../../hooks/useUnitEditScope';
import { Modal } from '../../../../components/ui/Modal';
import { AssetCard } from '../../../../components/assets/AssetCard';
import { AssetMovementListItem } from '../../../../components/assets/AssetMovementListItem';
import { AssetsListPDFButton } from '../../../../components/reports/AssetsListPDFButton';
import { AssetsListExcelButton } from '../../../../components/reports/AssetsListExcelButton';
import { UnitAssetTagAvailableForm } from '../../../Units/UnitAssetTagAvailableForm';
import { UnitAssetTagForm } from '../../../Units/UnitAssetTagForm';
import { PhotoViewer } from '../../../../components/ui/PhotoViewer';
import { OptimizedImage } from '../../../../components/ui/OptimizedImage';
import { toast } from 'sonner';
import { Loading } from '../../../../components/ui/Loading';
import { useDraggableScroll } from '../../../../hooks/useDraggableScroll';
import { useReloadAfterSync } from '../../../../hooks/useReloadAfterSync';
import { TabsBar } from '../../../../components/ui/TabsBar';
import { UnitDocumentsSection } from '../../../../components/units/UnitDocumentsSection';
import { UnitStructureOrganogram } from '../../../../components/units/UnitStructureOrganogram';
import { externalMapUrl, toCoords } from '../../../../utils/geo';
import { getRateBadge, getRateTotal, RateTone } from '../../../../utils/availabilityRate';


interface UnitDetailsProps {
    unit: Unit;
    onBack: () => void;
    onEdit?: () => void;
    onDelete?: () => void;
    onViewUnits?: () => void;
    onNewOrder?: () => void;
    onSelectAsset?: (asset: Asset) => void;
    onManageAvailability?: (item: any) => void;
}

// Subcomponent for Circular Gauge
const CircularGauge: React.FC<{ percentage: number; size?: number; strokeWidth?: number; color?: string }> = ({
    percentage,
    size = 48, // Reduced to fit the ServiceCard icon slot
    strokeWidth = 4,
    color = 'text-emerald-500'
}) => {
    const radius = (size - strokeWidth) / 2;
    const circumference = radius * 2 * Math.PI;
    const offset = circumference - (percentage / 100) * circumference;

    return (
        <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
            <svg width={size} height={size} className="transform -rotate-90">
                {/* Background circle */}
                <circle
                    cx={size / 2}
                    cy={size / 2}
                    r={radius}
                    stroke="currentColor"
                    strokeWidth={strokeWidth}
                    fill="transparent"
                    className="text-slate-200 dark:text-slate-800"
                />
                {/* Progress circle */}
                <circle
                    cx={size / 2}
                    cy={size / 2}
                    r={radius}
                    stroke="currentColor"
                    strokeWidth={strokeWidth}
                    fill="transparent"
                    strokeDasharray={circumference}
                    strokeDashoffset={offset}
                    strokeLinecap="round"
                    className={`${color} transition-all duration-500 ease-out`}
                />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-[10px] font-black leading-none">{percentage}%</span>
            </div>
        </div>
    );
};

const RATE_TONE_CLASSES: Record<RateTone, string> = {
    green: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
    red: 'bg-red-500/10 text-red-600 dark:text-red-400',
    gray: 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400',
};

const UNIT_TABS = ['Setores', 'Documentos'];

/** Última aba aberta nesta unidade, no aparelho. */
const savedUnitTab = (unitId: string): string => {
    const saved = localStorage.getItem(`unit_tab_${unitId}`);
    return saved && UNIT_TABS.includes(saved) ? saved : UNIT_TABS[0];
};

const UnitDetailsContent: React.FC<UnitDetailsProps> = ({
    unit,
    onBack,
    onEdit,
    onDelete,
    onViewUnits,
    onNewOrder,
    onSelectAsset,
    onManageAvailability
}) => {
    const { canView, canCreate } = usePermissions();
    // Setor com o modal de informe de disponibilidade aberto
    const [informingSector, setInformingSector] = useState<any>(null);
    // Gestão da unidade (editar/excluir): rota units + escopo de cliente
    const { canEditUnit, canDeleteUnit } = useUnitEditScope();
    const [selectedSector, setSelectedSector] = useState<string | null>(() => {
        return localStorage.getItem(`unit_active_sector_${unit.id}`);
    });
    const [sectors, setSectors] = useState<any[]>([]);
    const [availabilityItems, setAvailabilityItems] = useState<any[]>([]);
    const [isLoadingAvailability, setIsLoadingAvailability] = useState(false);
    const [showMenu, setShowMenu] = useState(false);
    const [isHeaderExpanded, setIsHeaderExpanded] = useState(false);
    const [selectedSystemTab, setSelectedSystemTab] = useState(() => {
        return localStorage.getItem(`unit_sector_${unit.id}`) || 'Tratamento Preliminar';
    });
    const [isSectorFormOpen, setIsSectorFormOpen] = useState(false);
    const [editingSector, setEditingSector] = useState<any>(null);
    const [isAssetsModalOpen, setIsAssetsModalOpen] = useState(false);
    const [modalAssets, setModalAssets] = useState<Asset[]>([]);
    const [isLoadingAssets, setIsLoadingAssets] = useState(false);
    const [selectedTagName, setSelectedTagName] = useState('');
    const [selectedTagDetails, setSelectedTagDetails] = useState('');
    const [isMovedAssetsModalOpen, setIsMovedAssetsModalOpen] = useState(false);
    const [movedAssets, setMovedAssets] = useState<OrderVisitAssetView[]>([]);
    const [isLoadingMovedAssets, setIsLoadingMovedAssets] = useState(false);
    const [movedTagName, setMovedTagName] = useState('');
    const sectorsScroll = useDraggableScroll();
    const [movedTagDetails, setMovedTagDetails] = useState('');
    const [lightboxImage, setLightboxImage] = useState<string | null>(null);

    /** Alterna a seção Setores entre cards de resumo e organograma */
    const [structureMode, setStructureMode] = useState(false);

    // A escolha vale para a unidade em que foi feita: ao trocar de unidade, vale a salva da nova.
    const [chosenTab, setChosenTab] = useState<{ unitId: string; tab: string } | null>(null);
    const activeTab = chosenTab?.unitId === unit.id ? chosenTab.tab : savedUnitTab(unit.id);
    const handleTabChange = (tab: string) => {
        localStorage.setItem(`unit_tab_${unit.id}`, tab);
        setChosenTab({ unitId: unit.id, tab });
    };

    // Persist sector selection
    useEffect(() => {
        if (selectedSystemTab && selectedSystemTab !== 'Tratamento Preliminar') {
            localStorage.setItem(`unit_sector_${unit.id}`, selectedSystemTab);
        }
    }, [selectedSystemTab, unit.id]);

    // Persist active sector selection
    useEffect(() => {
        if (selectedSector) {
            localStorage.setItem(`unit_active_sector_${unit.id}`, selectedSector);
        }
    }, [selectedSector, unit.id]);

    // Restore modal state if returning from asset details
    useEffect(() => {
        const savedModal = localStorage.getItem(`unit_modal_${unit.id}`);
        if (savedModal) {
            try {
                const { tagId, tagName, tagDetails } = JSON.parse(savedModal);
                handleShowAssets(tagId, tagName, tagDetails);
            } catch (e) {
                console.error("Error restoring modal state", e);
            }
        }
    }, [unit.id]);

    const handleShowAssets = async (tagId: string, tagName: string, tagDetails: string) => {
        setIsLoadingAssets(true);
        setSelectedTagName(tagName);
        setSelectedTagDetails(tagDetails);
        setIsAssetsModalOpen(true);

        // Save state for restoration if user navigates to asset details
        localStorage.setItem(`unit_modal_${unit.id}`, JSON.stringify({ tagId, tagName, tagDetails }));

        try {
            const assets = await dataService.getAssets('all', '', unit.id, tagId);
            setModalAssets(assets);
        } catch (error) {
            console.error('Error loading assets', error);
            toast.error('Erro ao carregar ativos');
        } finally {
            setIsLoadingAssets(false);
        }
    };

    const handleShowMovedAssets = async (unitAssetTagId: string, tagName: string, tagDetails: string) => {
        setIsLoadingMovedAssets(true);
        setMovedTagName(tagName);
        setMovedTagDetails(tagDetails);
        setIsMovedAssetsModalOpen(true);

        try {
            const assets = await dataService.getMovedAssetsByUnitAssetTagId(unitAssetTagId);
            setMovedAssets(assets);
        } catch (error) {
            console.error('Error loading moved assets', error);
            toast.error('Erro ao carregar ativos movidos');
        } finally {
            setIsLoadingMovedAssets(false);
        }
    };

    const handleMovedAssetClick = (ova: OrderVisitAssetView) => {
        const asset: Asset = {
            id: ova.assetId,
            code: ova.code,
            description: ova.description,
            brand: ova.brand,
            model: ova.model,
            serial: ova.serial,
            location: ova.location,
            unitId: ova.beforeUnitId,
            unitDescriptionFull: ova.beforeUnitDescription,
            statusId: ova.beforeStatusId,
            statusCode: ova.beforeStatusDescription,
            statusColor: ova.beforeStatusColor,
            statusAt: ova.beforeStatusAt,
            imgUrl: ova.imgUrl,
        };
        onSelectAsset?.(asset);
    };


    const loadSectors = React.useCallback(async () => {
        if (unit?.id) {
            try {
                const data = await dataService.getUnitAssetTags(unit.id);
                setSectors(data);
                if (data.length > 0 && !selectedSector) {
                    setSelectedSector(data[0].id);
                }
            } catch (error) {
                console.error('Failed to load sectors', error);
            }
        }
    }, [unit?.id, selectedSector]);

    useEffect(() => {
        loadSectors();
    }, [loadSectors]);

    // Scroll to selected sector on load (e ao voltar para a aba Setores)
    useEffect(() => {
        if (selectedSector && sectors.length > 0) {
            const timer = setTimeout(() => {
                const element = document.getElementById(`sector-card-${selectedSector}`);
                if (element) {
                    element.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
                }
            }, 300); // Small delay to ensure render is complete
            return () => clearTimeout(timer);
        }
    }, [sectors, selectedSector, activeTab]);

    const fetchAvailability = React.useCallback(async () => {
        if (unit?.id && selectedSector) {
            setIsLoadingAvailability(true);
            try {
                const data = await dataService.getUnitAssetTagsItems(unit.id, selectedSector);
                setAvailabilityItems(data);
            } catch (error) {
                console.error('Failed to load availability items', error);
            } finally {
                setIsLoadingAvailability(false);
            }
        } else {
            setAvailabilityItems([]);
        }
    }, [unit?.id, selectedSector]);    useEffect(() => {
        fetchAvailability();
    }, [fetchAvailability]);

    // Conexão de volta ou fila enviada com a tela aberta: busca de novo
    useReloadAfterSync(() => {
        loadSectors();
        fetchAvailability();
    });

    // Realtime: disponibilidade (bolinha verde/vermelha) e setores atualizam ao vivo
    useEffect(() => {
        if (!unit?.id) return;
        let timer: ReturnType<typeof setTimeout> | undefined;
        const channel = supabase
            .channel(`unit-availability-${unit.id}`)
            .on(
                'postgres_changes',
                {
                    event: '*',
                    schema: 'public',
                    table: 'cfg_units_assets_tags',
                    filter: `unit_id=eq.${unit.id}`
                },
                () => {
                    // Cascata atualiza várias linhas em rajada — debounce do refetch
                    clearTimeout(timer);
                    timer = setTimeout(() => {
                        loadSectors();
                        fetchAvailability();
                    }, 250);
                }
            )
            .subscribe();
        return () => {
            clearTimeout(timer);
            supabase.removeChannel(channel);
        };
    }, [unit?.id, loadSectors, fetchAvailability]);

    const handleSendWhatsApp = async (item: any) => {
        try {
            const statusLabel = item.status === 'ready' ? 'DISPONÍVEL' : 'INDISPONÍVEL';
            const reportedAtFormatted = item.time ? `${item.time}h` : '';

            const message =
                `${statusLabel}\n` +
                `${unit.descriptionFull}\n` +
                `${item.name}\n` +
                (item.unavailableReason ? `${item.unavailableReason}\n` : '') +
                `${item.subtitle || 'Sem observações'}\n\n` +
                `${item.reportedUserShortName || ''}\n` +
                `${reportedAtFormatted}`;

            const imgUrl = item.reportedImageOriginal || item.reportedImage || '';

            toast.loading('Enviando WhatsApp...', { id: 'wp-send' });
            // Destino: grupo de WhatsApp do SISTEMA (pai) da unidade
            const result = await dataService.sendAssetAvailabilityWhatsAppMessage({
                message,
                imageUrl: imgUrl,
                systemParentId: unit.systemParentId,
            });
            if (!result.sent) {
                toast.error('Sistema sem grupo de WhatsApp configurado. Mensagem não enviada.', { id: 'wp-send' });
                return;
            }
            toast.success('Mensagem enviada!', { id: 'wp-send' });
        } catch (err) {
            console.error('[WhatsApp] Erro ao enviar:', err);
            toast.error('Falha ao enviar WhatsApp', { id: 'wp-send' });
        }
    };

    // Mock data for the specific image layout
    const stats = [
        { label: 'SERVIÇOS', value: '3', icon: 'construction', color: 'text-blue-500', bgColor: 'bg-blue-500/10' },
        { label: 'ALERTAS', value: '1', icon: 'warning', color: 'text-orange-500', bgColor: 'bg-orange-500/10' },
        { label: 'TÉCNICOS', value: '4', icon: 'groups', color: 'text-emerald-500', bgColor: 'bg-emerald-500/10' },
    ];

    const recentAlerts = [
        { id: '1', type: 'critical', message: 'Nível crítico no reservatório de entrada', time: '10 min atrás' },
        { id: '2', type: 'warning', message: 'Manutenção preventiva agendada para amanhã', time: '2h atrás' },
    ];


    const operationalSystems = [
        { name: 'Tratamento Preliminar', status: 'online', components: 8 },
        { name: 'Decantação Primária', status: 'maintenance', components: 4 },
        { name: 'Tratamento Biológico', status: 'online', components: 12 },
        { name: 'Desinfecção', status: 'standby', components: 6 },
    ];



    return (
        <div className="flex flex-col h-full bg-background-light dark:bg-background-dark text-slate-900 dark:text-white relative">
            <div className={`flex-1 overflow-y-auto no-scrollbar relative transition-all duration-500 ${isHeaderExpanded ? 'overflow-hidden' : ''}`}>
                {/* Floating Top Controls */}
                <div className="absolute top-4 left-4 right-4 z-60 flex justify-end pointer-events-none">

                    {(onEdit || onDelete) && (
                        <div className="relative pointer-events-auto">
                            <button aria-label="Mais opções"
                                onClick={(e) => { e.stopPropagation(); setShowMenu(!showMenu); }}
                                className={`w-10 h-10 flex items-center justify-center rounded-full bg-black/20 backdrop-blur-md border border-white/20 text-white hover:bg-black/40 transition-all ${showMenu ? 'bg-black/40' : ''}`}
                            >
                                <span className="material-symbols-outlined">more_vert</span>
                            </button>

                            {showMenu && (
                                <>
                                    <div className="fixed inset-0 z-10" onClick={() => setShowMenu(false)} />
                                    <div className="absolute right-0 mt-2 w-48 bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-100 dark:border-slate-800 z-20 py-2 overflow-hidden animate-in fade-in zoom-in duration-200">
                                        {onEdit && canEditUnit(unit.clientsIds) && (
                                            <button
                                                onClick={() => { setShowMenu(false); onEdit(); }}
                                                className="w-full text-left px-4 py-3 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/50 flex items-center gap-3 transition-colors"
                                            >
                                                <span className="material-symbols-outlined text-blue-500">edit</span>
                                                <span className="font-medium">Editar Unidade</span>
                                            </button>
                                        )}
                                        {onDelete && canDeleteUnit(unit.clientsIds) && (
                                            <button
                                                onClick={() => { setShowMenu(false); onDelete(); }}
                                                className="w-full text-left px-4 py-3 text-sm text-red-600 hover:bg-red-50 dark:hover:bg-red-900/10 flex items-center gap-3 transition-colors border-t border-slate-50 dark:border-slate-800/50"
                                            >
                                                <span className="material-symbols-outlined">delete</span>
                                                <span className="font-medium">Excluir Unidade</span>
                                            </button>
                                        )}
                                    </div>
                                </>
                            )}
                        </div>
                    )}
                </div>

                {/* Hero Cover Image */}
                <div
                    onClick={() => setIsHeaderExpanded(!isHeaderExpanded)}
                    className={`w-full relative border-b border-slate-100 dark:border-slate-800 overflow-hidden transition-all duration-700 ease-in-out cursor-pointer group ${isHeaderExpanded ? 'h-[75vh] md:h-[85vh]' : 'aspect-video md:aspect-auto md:h-[350px]'
                        } `}
                >
                    <Avatar
                        src={unit.logoUrl}
                        alt={unit.description}
                        shape="rounded"
                        className="w-full! h-full! rounded-none! border-none! shadow-none! transition-transform duration-700 group-hover:scale-105"
                    />

                    {/* Subtle Overlay */}
                    <div className="absolute inset-0 bg-linear-to-t from-black/40 via-transparent to-black/20 pointer-events-none" />

                    {/* Expand Indicator */}
                    <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                        <div className="bg-black/20 backdrop-blur-md rounded-full p-4 border border-white/20">
                            <span className="material-symbols-outlined text-white text-3xl">
                                {isHeaderExpanded ? 'close_fullscreen' : 'expand_content'}
                            </span>
                        </div>
                    </div>



                    {/* Expand/Collapse Label */}
                    <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-40 transition-all duration-500 bg-white/10 backdrop-blur-md px-4 py-1.5 rounded-full border border-white/10 opacity-0 group-hover:opacity-100">
                        <span className="text-[10px] font-black text-white uppercase tracking-[0.2em]">
                            {isHeaderExpanded ? 'Toque para fechar' : 'Toque para expandir'}
                        </span>
                    </div>
                </div>

                <div className={`p-4 space-y-8 pb-32 relative md:max-w-5xl md:mx-auto transition-all duration-700 ease-in-out ${isHeaderExpanded ? 'translate-y-20 opacity-0 pointer-events-none' : 'opacity-100'
                    }`}>
                    {/* Unit Card Styled like UnitsSearch (Chevron removed) */}
                    <UnitCardDetail unit={unit} />

                    <TabsBar tabs={UNIT_TABS} activeTab={activeTab} onTabChange={handleTabChange} />

                    {/* Aba Setores: continua montada fora dela, para manter seleção, organograma e rolagem */}
                    <div data-testid="unit-tab-setores" className={`space-y-8 ${activeTab === 'Setores' ? '' : 'hidden'}`}>
                        {/* Setores (Sectors) - From User Image 2 */}
                        <div className="space-y-4">
                            <div className="flex items-center justify-end px-1">
                                <div className="flex items-center gap-2">
                                    <button
                                        onClick={() => setStructureMode(v => !v)}
                                        className={`w-10 h-10 flex items-center justify-center border rounded-xl transition-all active:scale-95 shadow-sm ${structureMode
                                            ? 'bg-primary/10 border-primary/30 text-primary'
                                            : 'bg-slate-50 dark:bg-slate-800/40 border-slate-100 dark:border-slate-800 text-slate-400 hover:text-primary'
                                            }`}
                                        title={structureMode ? 'Ocultar organograma' : 'Estrutura da Unidade (organograma)'}
                                    >
                                        <span className="material-symbols-outlined text-[20px]">{structureMode ? 'grid_view' : 'account_tree'}</span>
                                    </button>
                                    <AssetsListExcelButton
                                        unitId={unit.id}
                                        unitName={unit.description}
                                    />
                                    <AssetsListPDFButton
                                        unitId={unit.id}
                                        unitName={unit.description}
                                    />
                                </div>
                            </div>

                            <div
                                ref={sectorsScroll.ref}
                                onMouseDown={sectorsScroll.onMouseDown}
                                onTouchStart={sectorsScroll.onTouchStart}
                                onClickCapture={sectorsScroll.onClickCapture}
                                className="flex overflow-x-auto no-scrollbar gap-4 px-1 pb-2 cursor-grab active:cursor-grabbing"
                            >
                                 {sectors.map((sector) => (
                                    <div
                                        key={sector.id}
                                        id={`sector-card-${sector.id}`}
                                        onClick={() => setSelectedSector(sector.id)}
                                        className={`shrink-0 w-[130px] h-[130px] bg-white dark:bg-card-dark rounded-xl p-3 shadow-sm border-2 transition-all cursor-pointer flex flex-col items-center justify-between hover:border-primary/50 group ${selectedSector === sector.id
                                            ? 'border-primary ring-2 ring-primary/20 shadow-lg shadow-primary/10'
                                            : 'border-slate-200 dark:border-slate-800'
                                            }`}
                                    >
                                        {/* Label with specific Image 2 layout (centered text at top) */}
                                        <div className="flex flex-col items-center text-center min-h-[28px] justify-start mt-1">
                                            <h4 className="text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider truncate w-full">
                                                {sector.name}
                                            </h4>
                                            {sector.subtitle && (
                                                <p className="text-[9px] font-bold text-slate-400 dark:text-slate-500 mt-0.5">
                                                    {sector.subtitle}
                                                </p>
                                            )}
                                        </div>

                                        {/* Gauge (acting as the icon/visual focus) */}
                                        <div className="flex justify-center py-1">
                                            <CircularGauge
                                                percentage={sector.progress}
                                                color={
                                                    sector.progress <= 50 ? "text-red-500 dark:text-red-400" :
                                                        sector.progress <= 85 ? "text-orange-500 dark:text-orange-400" :
                                                            "text-green-500 dark:text-green-400"
                                                }
                                            />
                                        </div>

                                        {/* Footer (Time) */}
                                        <div className="text-center">
                                            <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 whitespace-nowrap">
                                                {sector.lastUpdate}
                                            </span>
                                        </div>
                                    </div>
                                ))}

                                {/* Add Sector Card */}
                                {canCreate('units_assets_tags') && (
                                <div
                                    className="shrink-0 w-[130px] h-[130px] bg-slate-50/50 dark:bg-slate-900/30 border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-xl p-3 flex flex-col items-center justify-between cursor-pointer hover:border-primary/50 hover:bg-primary/5 transition-all group"
                                    onClick={() => setIsSectorFormOpen(true)}
                                >
                                    <div className="flex flex-col items-center text-center min-h-[28px] justify-start mt-1">
                                        <h4 className="text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider">Novo Setor</h4>
                                        <p className="text-[9px] font-bold text-transparent select-none mt-0.5 line-clamp-1">Spacer</p>
                                    </div>

                                    <div className="flex justify-center py-1">
                                        <div className="w-12 h-12 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center group-hover:bg-primary/10 transition-colors">
                                            <span className="material-symbols-outlined text-slate-400 dark:text-slate-500 group-hover:text-primary transition-colors">add</span>
                                        </div>
                                    </div>

                                    <div className="text-center">
                                        <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 whitespace-nowrap">
                                            Adicionar
                                        </span>
                                    </div>
                                </div>
                                )}
                            </div>

                            {/* Organograma embutido (alternância com os cards de resumo) */}
                            {structureMode && (
                                <UnitStructureOrganogram
                                    unitId={unit.id}
                                    unitName={unit.description || unit.code}
                                    unitDescription={unit.descriptionFull}
                                    onStructureChanged={() => {
                                        loadSectors();
                                        fetchAvailability();
                                    }}
                                />
                            )}
                        </div>

                        {/* Availability Section (Disponibilidade) - New */}
                        <div className={`space-y-4 pt-2 ${structureMode ? 'hidden' : ''}`}>
                            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                                    <h3 className="text-xs font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest">Disponibilidade</h3>
                                    {!isLoadingAvailability && availabilityItems.length > 0 && (() => {
                                        const total = getRateTotal(availabilityItems.map(i => i.originalData));
                                        const showWarning = !total.isComplete && canCreate('units_assets_tags');
                                        return (
                                            <span className={`inline-flex items-center gap-1 text-[11px] font-bold ${showWarning ? 'text-amber-600 dark:text-amber-400' : 'text-slate-500 dark:text-slate-400'}`}>
                                                {showWarning && <span aria-hidden="true" className="material-symbols-outlined text-[16px]">warning</span>}
                                                {total.label}
                                                {showWarning && ' · diferente de 100%'}
                                            </span>
                                        );
                                    })()}
                                </div>
                                {selectedSector && canView('units_assets_tags_assets') && (
                                    <div className="flex items-center gap-2">
                                        <AssetsListExcelButton
                                            unitId={unit.id}
                                            unitName={unit.description}
                                            assetTagId={selectedSector}
                                            assetTagName={sectors.find(sector => String(sector.id) === String(selectedSector))?.name}
                                        />
                                        <AssetsListPDFButton
                                            unitId={unit.id}
                                            unitName={unit.description}
                                            assetTagId={selectedSector}
                                            assetTagName={sectors.find(sector => String(sector.id) === String(selectedSector))?.name}
                                        />
                                    </div>
                                )}
                            </div>

                            <div className="space-y-4">
                                {isLoadingAvailability ? (
                                    <div className="flex justify-center py-8">
                                        <Loading size="md" overlay={false} />
                                    </div>
                                ) : availabilityItems.length === 0 ? (
                                    <div className="text-center py-8 text-slate-500 dark:text-slate-400 text-sm">
                                        Nenhum item de disponibilidade encontrado.
                                    </div>
                                ) : availabilityItems.map((item) => (
                                    <div key={item.id} className="relative overflow-hidden group hover:shadow-2xl hover:shadow-primary/5 dark:hover:shadow-primary/10 transition-all duration-500 rounded-3xl border-2 border-slate-100 dark:border-slate-800/80 bg-white/70 dark:bg-slate-900/70 p-5 backdrop-blur-md mx-1">
                                        {/* Top Bar: Title (Left) + Actions (Right) */}
                                        <div className="flex items-start justify-between gap-3 mb-4 -mx-1 -mt-1">
                                            <div className="flex-1 min-w-0">
                                                <h4 className="font-bold text-slate-500 dark:text-slate-400 text-[11px] uppercase tracking-wider mb-0.5">
                                                    {item.originalData.asset_tag_description}
                                                </h4>
                                                <p className="text-sm font-bold text-slate-700 dark:text-slate-200 leading-tight">
                                                    {item.originalData.asset_tag_sub_description || item.name}
                                                </p>
                                                <div className="mt-1.5 flex flex-wrap gap-2">
                                                    <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[11px] font-bold text-slate-600 dark:text-slate-400">
                                                        {item.details || 'N/A'}
                                                    </span>
                                                    {(() => {
                                                        const rate = getRateBadge(item.originalData.asset_available_rate, item.originalData.last_asset_available_rate);
                                                        return (
                                                            <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold ${RATE_TONE_CLASSES[rate.tone]}`}>
                                                                {rate.label}
                                                            </span>
                                                        );
                                                    })()}
                                                </div>
                                            </div>
                                            <div className="flex items-center gap-2 shrink-0">
                                                {(() => {
                                                    const coords = toCoords(item.originalData.latitude, item.originalData.longitude);
                                                    return coords && (
                                                        <button
                                                            onClick={(e) => { e.stopPropagation(); window.open(externalMapUrl(coords), '_blank', 'noopener'); }}
                                                            className="w-10 h-10 flex items-center justify-center bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800 rounded-xl text-slate-400 hover:text-primary transition-all active:scale-95 shadow-sm"
                                                            title="Abrir no mapa"
                                                        >
                                                            <span className="material-symbols-outlined text-[20px]">location_on</span>
                                                        </button>
                                                    );
                                                })()}
                                                {canCreate('units_assets_tags') && (
                                                    <button
                                                        onClick={(e) => { e.stopPropagation(); setEditingSector(item.originalData); setIsSectorFormOpen(true); }}
                                                        className="w-10 h-10 flex items-center justify-center bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800 rounded-xl text-slate-400 hover:text-primary transition-all active:scale-95 shadow-sm"
                                                        title="Editar"
                                                    >
                                                        <span className="material-symbols-outlined text-[20px]">edit</span>
                                                    </button>
                                                )}
                                                {canView('units_assets_tags_whatsapp') && (
                                                    <button
                                                        onClick={(e) => { e.stopPropagation(); handleSendWhatsApp(item); }}
                                                        className="w-10 h-10 flex items-center justify-center bg-green-50 dark:bg-green-500/10 border border-green-100 dark:border-green-500/20 rounded-xl text-green-500 hover:bg-green-500 hover:text-white transition-all active:scale-95 shadow-sm shadow-green-500/10"
                                                        title="Enviar WhatsApp"
                                                    >
                                                        <svg viewBox="0 0 24 24" className="w-5 h-5 fill-current" xmlns="http://www.w3.org/2000/svg">
                                                            <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
                                                        </svg>
                                                    </button>
                                                )}
                                                {canView('assets_available_history') && (
                                                    <button
                                                        onClick={(e) => { e.stopPropagation(); onManageAvailability?.(item); }}
                                                        className="w-10 h-10 flex items-center justify-center bg-blue-50 dark:bg-blue-500/10 border border-blue-100 dark:border-blue-500/20 rounded-xl text-blue-500 hover:bg-blue-500 hover:text-white transition-all active:scale-95 shadow-sm shadow-blue-500/10"
                                                        title="Histórico"
                                                    >
                                                        <span className="material-symbols-outlined text-[20px]">history</span>
                                                    </button>
                                                )}
                                            </div>
                                        </div>

                                        {/* Status Section */}
                                        <div className="flex flex-col gap-3 mb-3">
                                        
                                            {/* Top Row: Icon (Left) + Text (Middle) + Optional Photo (Right) */}
                                            <div className="flex items-start gap-3 w-full">
                                                {/* Left Icon */}
                                                <div
                                                    onClick={(e) => { e.stopPropagation(); onManageAvailability?.(item); }}
                                                    className={`relative w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 transition-all duration-300 group-hover:scale-110 group-hover:rotate-6 shadow-sm cursor-pointer ${item.status === 'ready'
                                                    ? 'bg-linear-to-br from-teal-500 to-teal-600 shadow-teal-500/40 dark:shadow-teal-500/30'
                                                    : 'bg-linear-to-br from-red-500 to-red-600 shadow-red-500/40 dark:shadow-red-500/30'
                                                    }`}>
                                                    <div className="absolute inset-0 rounded-2xl bg-white/20 opacity-0 group-hover:opacity-100 transition-opacity duration-300"></div>
                                                    <span className="material-symbols-outlined text-white text-[28px] relative z-10 drop-shadow-sm" style={{ fontVariationSettings: '"FILL" 1, "wght" 400' }}>
                                                        {item.status === 'ready' ? 'thumb_up' : 'thumb_down'}
                                                    </span>
                                                </div>

                                                {/* Middle Content */}
                                                <div className="flex-1 min-w-0 flex flex-col justify-center min-h-[48px]">
                                                    {item.status === 'not_ready' && item.unavailableReason && (
                                                        <span className="text-[12px] font-bold text-red-500 leading-snug">
                                                            {item.unavailableReason}
                                                        </span>
                                                    )}
                                                    {item.subtitle && (
                                                        <p className="text-[11px] italic text-slate-400 dark:text-slate-500 leading-snug">
                                                            {item.subtitle}
                                                        </p>
                                                    )}
                                                </div>

                                                {/* Right Photo */}
                                                {item.reportedImage ? (
                                                    <div 
                                                        className="w-12 h-12 rounded-2xl shadow-sm border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shrink-0" 
                                                        title="Foto do Reporte"
                                                    >
                                                        <OptimizedImage
                                                            src={item.reportedImage}
                                                            alt="Foto Reporte"
                                                            className="w-full h-full object-cover transition-transform duration-500 hover:scale-110 cursor-pointer"
                                                            preset="thumbnail"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                setLightboxImage(item.reportedImageOriginal || item.reportedImage);
                                                            }}
                                                        />
                                                    </div>
                                                ) : (
                                                    <div 
                                                        className="w-12 h-12 rounded-2xl border-2 border-slate-200 border-dashed dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 flex items-center justify-center shrink-0 opacity-60 cursor-not-allowed" 
                                                        title="Sem foto anexada"
                                                    >
                                                        <span className="material-symbols-outlined text-slate-400 dark:text-slate-500 text-[20px]">
                                                            image_not_supported
                                                        </span>
                                                    </div>
                                                )}
                                            </div>

                                            {/* Bottom Row: Avatar + Date */}
                                            <div className="flex items-center gap-3 w-full">
                                                {item.companyAvatar && (
                                                    <div className="shrink-0 transition-transform duration-500 hover:scale-105" title="Empresa Responsável">
                                                        <Avatar 
                                                            src={item.companyAvatar} 
                                                            alt="Provider" 
                                                            shape="rounded"
                                                            className="w-[46px]! h-[46px]!"
                                                        />
                                                    </div>
                                                )}
                                                <div className="flex flex-col justify-center overflow-hidden">
                                                    <span className="text-[12px] font-bold text-slate-700 dark:text-slate-300 leading-tight mb-0.5 truncate">
                                                        {item.reportedUserShortName}
                                                    </span>
                                                    <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 leading-tight truncate">
                                                        {item.time} • {item.relativeTime}
                                                    </span>
                                                </div>
                                            </div>
                                        </div>                                    {/* New Action Row: Inform Availability */}
                                        {canCreate('assets_available') && (() => {
                                            const underCascade = item.underCascade === true;
                                            const cascadeRoot = item.cascadeRootName || 'setor pai';
                                            const informDisabled = !item.isActive || underCascade;
                                            return (
                                            <div className="mt-auto pt-2 px-1 flex flex-col items-center group/action-row">
                                                <button
                                                    onClick={(e) => { 
                                                        e.stopPropagation(); 
                                                        if (item.isActive && !underCascade) {
                                                            setInformingSector(item);
                                                        }
                                                    }}
                                                    disabled={informDisabled}
                                                    title={underCascade
                                                        ? `Disponibilidade dirigida pelo setor pai \u201c${cascadeRoot}\u201d (indispon\u00edvel) \u2014 informe pelo pai para liberar`
                                                        : undefined}
                                                    className={`w-full h-11 border rounded-2xl flex items-center justify-center gap-3 transition-all duration-300 active:scale-[0.98] group/btn ${informDisabled ? 'bg-slate-100 dark:bg-slate-800/40 border-slate-200 dark:border-slate-700 cursor-not-allowed opacity-50' : 'bg-white dark:bg-slate-900/60 hover:bg-emerald-500 hover:border-emerald-500 border-slate-200 dark:border-slate-800 group-hover/action-row:shadow-lg group-hover/action-row:shadow-emerald-500/10 cursor-pointer'}`}>
                                                    <div className={`w-8 h-8 rounded-xl flex items-center justify-center transition-colors ${informDisabled ? 'bg-slate-200/50 dark:bg-slate-700/30' : 'bg-emerald-500/10 dark:bg-emerald-500/20 group-hover/btn:bg-white/20'}`}>
                                                        <span className={`material-symbols-outlined text-[20px] transition-colors [font-variation-settings:'wght'_600] ${informDisabled ? 'text-slate-400 dark:text-slate-500' : 'text-emerald-500 dark:text-emerald-400 group-hover/btn:text-white'}`}>{underCascade ? 'lock' : 'assignment_turned_in'}</span>
                                                    </div>
                                                    <span className={`text-[11px] font-black uppercase tracking-widest transition-colors ${informDisabled ? 'text-slate-400 dark:text-slate-500' : 'text-slate-700 dark:text-slate-300 group-hover/btn:text-white'}`}>
                                                        {underCascade ? 'Bloqueado pelo setor pai' : 'Informar Disponibilidade'}
                                                    </span>
                                                </button>
                                            </div>
                                            );
                                        })()}

                                        {/* Footer Actions */}
                                        {(canView('units_assets_tags_assets_movements') || canView('units_assets_tags_assets')) && (
                                            <div className="mt-4 pt-2 flex items-center justify-between">
                                                {canView('units_assets_tags_assets_movements') && (
                                                    <button
                                                        onClick={(e) => { e.stopPropagation(); handleShowMovedAssets(item.id, item.name, item.details); }}
                                                        className="w-10 h-10 flex items-center justify-center bg-white dark:bg-slate-800 border-2 border-orange-500/30 rounded-2xl text-orange-500 active:scale-95 transition-transform hover:bg-orange-50 dark:hover:bg-slate-700"
                                                        title="Ativos movidos deste setor"
                                                    >
                                                        <span className="material-symbols-outlined text-[24px]">swap_vert</span>
                                                    </button>
                                                )}

                                                {canView('units_assets_tags_assets') && (
                                                    <button
                                                        onClick={() => handleShowAssets(item.id, item.name, item.details)}
                                                        className="w-10 h-10 flex items-center justify-center bg-white dark:bg-slate-800 border-2 border-blue-600/30 rounded-2xl text-blue-600 active:scale-95 transition-transform hover:bg-blue-50 dark:hover:bg-slate-700"
                                                        title="Visualizar Ativos"
                                                    >
                                                        <span className="material-symbols-outlined text-[24px]">directions_car</span>
                                                    </button>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                ))}
                            </div>
                        </div>

                    </div>

                    {activeTab === 'Documentos' && <UnitDocumentsSection key={unit.id} unitId={unit.id} />}

                    {/* Assets Modal */}
                    <Modal
                        isOpen={isAssetsModalOpen}
                        onClose={() => {
                            setIsAssetsModalOpen(false);
                            localStorage.removeItem(`unit_modal_${unit.id}`);
                        }}
                        title={
                            <div className="flex flex-col py-1">
                                <span className="text-[13px] font-black text-slate-400 dark:text-slate-500 uppercase leading-tight tracking-wide">
                                    {selectedTagName}
                                </span>
                                {selectedTagDetails && (
                                    <span className="text-[19px] font-black text-slate-900 dark:text-white uppercase leading-none mt-1.5 tracking-tight">
                                        {selectedTagDetails}
                                    </span>
                                )}
                            </div>
                        }
                        maxWidth="lg"
                        noPadding
                    >
                        <div className="p-3 min-h-[300px]">
                            {isLoadingAssets ? (
                                <div className="flex flex-col items-center justify-center py-20">
                                    <Loading size="md" overlay={false} />
                                    <p className="text-slate-500 font-bold animate-pulse">CARREGANDO ATIVOS...</p>
                                </div>
                            ) : modalAssets.length === 0 ? (
                                <div className="flex flex-col items-center justify-center py-20 text-center">
                                    <span className="material-symbols-outlined text-6xl text-slate-300 mb-4">inventory_2</span>
                                    <p className="text-slate-500 font-bold">Nenhum ativo encontrado para este setor.</p>
                                </div>
                            ) : (
                                <div className="grid grid-cols-1 gap-4 max-h-[70vh] overflow-y-auto no-scrollbar pb-6">
                                    {modalAssets.map(asset => (
                                        <AssetCard
                                            key={asset.id}
                                            asset={asset}
                                            onClick={() => onSelectAsset?.(asset)}
                                        />
                                    ))}
                                </div>
                            )}
                        </div>
                    </Modal>

                    {/* Moved Assets Modal */}
                    <Modal
                        isOpen={isMovedAssetsModalOpen}
                        onClose={() => setIsMovedAssetsModalOpen(false)}
                        title={
                            <div className="flex flex-col py-1">
                                <span className="text-[13px] font-black text-slate-400 dark:text-slate-500 uppercase leading-tight tracking-wide">
                                    {movedTagName}
                                </span>
                                {movedTagDetails && (
                                    <span className="text-[19px] font-black text-slate-900 dark:text-white uppercase leading-none mt-1.5 tracking-tight">
                                        {movedTagDetails}
                                    </span>
                                )}
                                <span className="text-[13px] font-black text-orange-400 dark:text-orange-500 uppercase leading-tight tracking-wide flex items-center gap-1.5 mt-1">
                                    ATIVOS MOVIDOS
                                    <span className="material-symbols-outlined text-[14px]">swap_vert</span>
                                </span>
                            </div>
                        }
                        maxWidth="lg"
                        noPadding
                    >
                        <div className="p-3 min-h-[300px]">
                            {isLoadingMovedAssets ? (
                                <div className="flex flex-col items-center justify-center py-20">
                                    <Loading size="md" overlay={false} />
                                    <p className="text-slate-500 font-bold animate-pulse">CARREGANDO ATIVOS MOVIDOS...</p>
                                </div>
                            ) : movedAssets.length === 0 ? (
                                <div className="flex flex-col items-center justify-center py-20 text-center">
                                    <span className="material-symbols-outlined text-6xl text-slate-300 mb-4">move_item</span>
                                    <p className="text-slate-500 font-bold">Nenhum ativo movido encontrado para este setor.</p>
                                </div>
                            ) : (
                                <div className="grid grid-cols-1 gap-4 max-h-[70vh] overflow-y-auto scrollbar-primary pb-6 pr-2">
                                    {movedAssets.map(ova => (
                                        <AssetMovementListItem
                                            key={ova.id}
                                            asset={ova}
                                            onClick={() => handleMovedAssetClick(ova)}
                                        />
                                    ))}
                                </div>
                            )}
                        </div>
                    </Modal>
                    {/* Photo Viewer */}
                    {lightboxImage && (
                        <PhotoViewer 
                            src={lightboxImage} 
                            alt="Visualização do Reporte"
                            onClose={() => setLightboxImage(null)} 
                        />
                    )}

                    {informingSector && (
                        <UnitAssetTagAvailableForm
                            unitId={unit.id}
                            assetTagId={informingSector.id}
                            onClose={() => setInformingSector(null)}
                            onSave={() => {
                                loadSectors();
                                fetchAvailability();
                            }}
                        />
                    )}

                    {/* Sector Form Modal */}
                    <UnitAssetTagForm
                        isOpen={isSectorFormOpen}
                        onClose={() => { setIsSectorFormOpen(false); setEditingSector(null); }}
                        unitId={unit.id}
                        unitDescription={unit.descriptionFull || unit.description}
                        onCreated={() => {
                            loadSectors();
                            fetchAvailability();
                        }}
                        sectorData={editingSector}
                        unitCenter={toCoords(unit.latitude, unit.longitude)}
                    />

                </div>
            </div>
        </div>
    );
};

/** Acesso negado fica fora do conteúdo: assim os hooks do conteúdo nunca são pulados por um return antecipado. */
const UnitDetailsAccessDenied: React.FC<{ onBack?: () => void }> = ({ onBack }) => (
        <>
            <div className="flex flex-col items-center justify-center h-full p-8 text-center bg-background-light dark:bg-background-dark">
                <div className="w-20 h-20 rounded-full bg-red-50 dark:bg-red-900/20 flex items-center justify-center mb-4">
                    <span className="material-symbols-outlined text-red-500 text-[40px]">lock</span>
                </div>
                <h3 className="text-gray-900 dark:text-white font-bold text-lg mb-2">Acesso Negado</h3>
                <p className="text-gray-500 dark:text-gray-400 text-sm max-w-xs mb-6">
                    Você não tem permissão para visualizar os detalhes desta unidade.
                    Entre em contato com o administrador se acreditar que isso é um erro.
                </p>
                <button
                    onClick={onBack}
                    className="px-6 py-2 bg-primary text-white rounded-full font-bold shadow-lg shadow-primary/20 active:scale-95 transition-transform"
                >
                    Voltar
                </button>
            </div>
        </>
);

export const UnitDetails: React.FC<React.ComponentProps<typeof UnitDetailsContent>> = (props) => {
    const { canView } = usePermissions();
    if (!canView('units')) return <UnitDetailsAccessDenied onBack={props.onBack} />;
    return <UnitDetailsContent {...props} />;
};
