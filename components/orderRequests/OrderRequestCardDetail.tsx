import React, { useState, useMemo } from 'react';
import { Capacitor } from '@capacitor/core';
import { toast } from 'sonner';
import { Order, User } from '../../types';
import { Card } from '../ui/Card';
import { CompanyAvatar } from '../ui/CompanyAvatar';
import { formatDateTime, getPriorityColor, getStatusConfig, getTextColorForBg } from '../../utils/formatters';
import { OrderActionManager } from './OrderActionManager';
import { SuspendedReason } from './SuspendedReason';
import { dataService } from '../../services/dataService';
import { captureCardImage } from '../../services/media/screenshotService';
import { copyImageWithFallback } from '../../utils/imageClipboard';
import { PhotoViewer } from '../ui/PhotoViewer';
import { Avatar } from '../ui/Avatar';
import { Loading } from '../ui/Loading';
import { Marker } from '../ui/Marker';
import { CopyImageButton, RecordCardHeader } from '../ui/RecordCardHeader';
import { useUiVersion } from '../../contexts/UiVersionContext';


/** Equipe responsável e líder da OS (v_orders.team_code / team_description / team_leader_name_short). */
const OrderTeamLeaderLine: React.FC<{ order: Order }> = ({ order }) => {
    const teamCode = order.teamCode || (order as any).team_code;
    const teamDescription = order.teamDescription || (order as any).team_description;
    const leaderName = order.teamLeaderNameShort || (order as any).team_leader_name_short;
    if (!teamCode && !leaderName) {
        return (
            <span className="mt-0.5 text-xs font-bold text-slate-400 dark:text-slate-500 italic">
                Sem equipe definida
            </span>
        );
    }
    return (
        <span className="mt-0.5 text-xs min-w-0 truncate">
            <span
                className="font-black text-slate-700 dark:text-slate-200 uppercase"
                title={[teamCode, teamDescription].filter(Boolean).join(' - ') || undefined}
            >
                {teamCode || 'Equipe N/I'}
            </span>
            <span className="font-bold text-slate-600 dark:text-slate-300" title="Líder da equipe">
                {' | '}{leaderName || 'Sem líder'}
            </span>
        </span>
    );
};

interface OrderCardDetailProps {
    order: Order;
    currentUser?: User | null;
    onClick?: () => void;
    onStartVisit?: () => void;
    onTransferVisit?: () => void;
    onSuccess?: () => void;
    onEdit?: (order: Order) => void;
    isStartingVisit?: boolean;
    isTransferring?: boolean;
    noBorder?: boolean;
    noShadow?: boolean;
}

export const OrderCardDetail: React.FC<OrderCardDetailProps> = ({ order: req, currentUser, onClick, onStartVisit, onTransferVisit, onSuccess, onEdit, isStartingVisit, isTransferring, noBorder, noShadow }) => {
    const [showViewer, setShowViewer] = useState(false);
    const [viewerIndex, setViewerIndex] = useState(0);
    const statusCfg = getStatusConfig(req.statusId);
    const { isV2 } = useUiVersion();
    const isWeb = !Capacitor.isNativePlatform();

    const progressValue = useMemo(() => {
        if (req.progress === null || req.progress === undefined) return 0;
        const num = Number(String(req.progress).replace('%', ''));
        if (isNaN(num)) return 0;
        return num;
    }, [req.progress]);

    const imageUrls = useMemo(() => {
        // Robust handling of image filenames: handles camelCase, snake_case, and string or array formats
        let files = req.imgFilesNames || (req as any).img_files_names || req.images;

        if (typeof files === 'string' && files.length > 0) {
            try {
                if (files.startsWith('[') || files.startsWith('{')) {
                    files = JSON.parse(files.replace('{', '[').replace('}', ']'));
                } else {
                    files = files.split(',').map(s => s.trim());
                }
            } catch (e) {
                // Manual parse for postgres array format if JSON.parse fails
                files = files.replace(/[{}]/g, '').split(',').map(s => s.trim().replace(/"/g, ''));
            }
        }

        if (!files || !Array.isArray(files) || files.length === 0) return [];

        // Prefer explicit path from DB if available
        const folderPath = req.imgFilePath || (req as any).img_file_path || (req.companyId && req.id ? `companies/${req.companyId}/orders/${req.id}/images` : null);

        if (!folderPath) return [];

        return files.map(filename =>
            dataService.getPublicImageUrl(
                folderPath,
                filename,
                { width: 400, height: 400, resize: 'cover' }
            ) || ''
        ).filter(url => url !== '');
    }, [req.imgFilesNames, (req as any).img_files_names, req.images, req.imgFilePath, (req as any).img_file_path, req.companyId, req.id, (req as any).company_id]);

    const handleImageClick = (e: React.MouseEvent, index: number) => {
        e.stopPropagation();
        setViewerIndex(index);
        setShowViewer(true);
    };

    const [isCopying, setIsCopying] = useState(false);

    const handleCopyImage = async (e: React.MouseEvent) => {
        e.stopPropagation();
        if (isCopying) return;
        setIsCopying(true);
        try {
            const image = await captureCardImage(`order-${req.id}`);
            const result = await copyImageWithFallback(image, `OS-${req.orderMask || (req as any).order_mask || req.id}.png`);
            if (result === 'copied') {
                toast.success('Imagem copiada! Disponível para colar (Ctrl+V) onde quiser.');
            } else {
                toast.warning('Não foi possível copiar — imagem baixada. Anexe onde quiser.');
            }
        } catch (error: any) {
            if (error?.name !== 'AbortError') {
                toast.error(`Não foi possível gerar a imagem do card${error?.message ? `: ${error.message}` : '.'}`);
            }
        } finally {
            setIsCopying(false);
        }
    };

    // A view da OS só traz a localização da unidade; a do setor/posição é buscada no clique.
    const getSectorCoords = async () => {
        const locations = await dataService.getOrdersPositionsLocations([String(req.id)]);
        return locations.find(l => l.unitId === String(req.unitId)) ?? null;
    };

    return (
        <Card
            id={`order-${req.id}`}
            onClick={onClick}
            noBorder={noBorder}
            noShadow={noShadow}
            className="rounded-[16px]! hover:shadow-xl active:scale-[0.98] active:bg-slate-50 dark:active:bg-white/5 transition-all cursor-pointer group relative overflow-hidden"
        >
            {isV2 ? (
                <div className="mb-4">
                    <RecordCardHeader
                        mask={req.orderMask || (req as any).order_mask}
                        types={[req.typeCode || (req as any).type_code, req.typeSubCode || (req as any).type_sub_code, req.objectCode || (req as any).object_code].filter(Boolean).join('/') || 'OS'}
                        priorityCode={req.priorityCode || (req as any).priority_code}
                        priorityColor={req.priorityColor || (req as any).priority_color}
                        actions={<>
                            {isWeb && <CopyImageButton subject="OS" isCopying={isCopying} onCopy={handleCopyImage} />}
                            <CompanyAvatar src={req.providerLogo || (req as any).provider_logo || undefined} name={req.providerCompanyName || (req as any).provider_company_name || 'Provider'} size="md" />
                        </>}
                    />
                </div>
            ) : (
            <div className="flex justify-between items-start mb-4">
                <div
                    className={`flex flex-col gap-0.5 px-4 py-2.5 rounded-[16px] shadow-lg transform transition-transform group-hover:scale-105 min-w-[140px] ${getTextColorForBg(getPriorityColor(req.priorityColor || req.priorityCode || (req as any).priority_code || (req as any).priority_color))}`}
                    style={{ backgroundColor: getPriorityColor(req.priorityColor || req.priorityCode || (req as any).priority_code || (req as any).priority_color) }}
                >
                    <span className="text-[18px] font-black leading-none tracking-tight">{req.orderMask || (req as any).order_mask}</span>
                    <div className="flex justify-between items-center w-full mt-1">
                        <span className="text-[9px] font-bold opacity-90 uppercase tracking-tighter">OS {req.typeCode || (req as any).type_code}/{req.typeSubCode || (req as any).type_sub_code}/{req.objectCode || (req as any).object_code}</span>
                        <span className="text-[9px] font-black opacity-80">{req.priorityCode || (req as any).priority_code}</span>
                    </div>
                </div>
                <div className="flex items-center gap-3">
                    {isWeb && (
                        <button
                            title={isCopying ? 'Gerando imagem...' : 'Copiar imagem da OS (Ctrl+C)'}
                            aria-label="Copiar imagem da OS"
                            disabled={isCopying}
                            className={`transition-all active:scale-90 disabled:opacity-60 ${isCopying ? 'text-primary' : 'text-slate-400 hover:text-primary'}`}
                            onClick={handleCopyImage}
                        >
                            {isCopying ? (
                                <span
                                    className="material-symbols-outlined animate-spin"
                                    style={{ fontSize: '28px' }}
                                >
                                    progress_activity
                                </span>
                            ) : (
                                <span className="material-symbols-outlined" style={{ fontSize: '28px' }}>
                                    content_copy
                                </span>
                            )}
                        </button>
                    )}
                    <CompanyAvatar src={req.providerLogo || (req as any).provider_logo || undefined} name={req.providerCompanyName || (req as any).provider_company_name || 'Provider'} size="md" className="shadow-lg transform group-hover:scale-110 transition-transform" />
                </div>
            </div>
            )}

            <div className="flex items-stretch justify-between gap-2 min-w-0 mb-0.5 mt-0.5">
                <div className="flex flex-col justify-center flex-1 min-w-0">
                    {req.clientName && (
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-0 leading-tight break-words">{req.clientName}</p>
                    )}
                    <h3 className="font-black text-slate-900 dark:text-white text-lg leading-tight break-words">
                        {req.unitDescription || req.typeDescription}
                    </h3>
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest leading-tight break-words">
                        {req.unitAssetTagDescription
                            ? `${req.unitAssetTagDescription}${req.assetTagSubDescription ? ` / ${req.assetTagSubDescription}` : ''}`
                            : req.typeDescription}
                    </p>
                </div>
                <Marker
                    latitude={req.unitLatitude}
                    longitude={req.unitLongitude}
                    address={req.unitDescription || req.typeDescription}
                    resolveCoords={getSectorCoords}
                    className="!w-12 !h-12 self-center shrink-0"
                />
            </div>
            <div className="relative">
                <p className="text-sm text-slate-600 dark:text-slate-400 mb-1 leading-tight whitespace-pre-line flex-1 pr-6">{req.requestedServices}</p>
            </div>
            {req.requestedServicesDoc && (
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2 truncate" title={req.requestedServicesDoc}>
                    <span className="font-semibold">Documento:</span> {req.requestedServicesDoc}
                </p>
            )}

            {/* Image Gallery */}
            {imageUrls.length > 0 && (
                <div className="flex gap-3 overflow-x-auto no-scrollbar pb-1 mb-4 items-center" onClick={(e) => e.stopPropagation()}>
                    {imageUrls.map((url, index) => (
                        <div
                            key={index}
                            onClick={(e) => handleImageClick(e, index)}
                            className="shrink-0 w-[90px] h-[90px] rounded-[14px] overflow-hidden shadow-sm cursor-pointer hover:opacity-90 transition-opacity relative group"
                        >
                            <Avatar
                                src={url}
                                alt={`Imagem ${index + 1}`}
                                shape="rounded"
                                className="w-full! h-full! rounded-none!"
                                imageClassName="hover:scale-105 transition-transform duration-500 object-cover"
                            />
                            <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors" />
                        </div>
                    ))}
                </div>
            )}

            <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 mb-2">
                <div className="text-xs font-bold text-slate-500 dark:text-slate-400">
                    {req.requesterName || 'Solicitante não identificado'}
                </div>
                <div className="text-xs font-bold text-slate-500 dark:text-slate-400 text-right">{req.requesterTeamCode}</div>
                <div className="text-xs font-bold text-slate-400 dark:text-slate-500">{req.requesterPhone || req.phone}</div>
                <div className="text-xs font-bold text-slate-400 dark:text-slate-500 text-right">{formatDateTime(req.requestedAt)}</div>
            </div>

            <div className="mt-3 mb-2 flex items-center gap-2">
                <div className="flex-1 h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                        className={`h-full transition-all duration-500 ${statusCfg.barColor}`}
                        style={{ width: `${Math.min(100, Math.max(0, progressValue))}%` }}
                    />
                </div>
                <span className="text-[10px] font-black text-slate-900 dark:text-white leading-none">
                    {Math.round(progressValue)}%
                </span>
            </div>


            <div className="pt-1">
                <div className="flex justify-between items-start mb-2">
                    <div className="flex flex-col min-w-0">
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wide truncate">{req.contractDescription}</span>
                        <span className="text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wide truncate">
                            {req.causeReasonDescription || (req as any).cause_reason_description || 'CAUSA N/I'}
                        </span>
                    </div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wide">{req.planDescription === 'N/I' ? 'Plano N/I' : req.planDescription}</span>
                </div>

                {/* Status Info — mesmo estilo do card do dashboard (SS cancelada) */}
                {req.statusId === 7 && (req.cancelReasonDescription || req.cancelComments) ? (
                    <div className={`flex flex-col p-2.5 rounded-xl mt-2 ${statusCfg.bgColor}`}>
                        <div className="flex items-center gap-2">
                            <span className={`material-symbols-outlined text-lg ${statusCfg.color}`}>{statusCfg.icon}</span>
                            <div className="flex flex-col min-w-0 flex-1">
                                <span className={`text-xs font-bold ${statusCfg.color}`}>{req.statusDescription || statusCfg.label}</span>
                                <span className="text-xs text-slate-500 dark:text-slate-400">
                                    {formatDateTime(req.statusAt || (req as any).status_at)}
                                    {req.canceledUserNameShort && ` • ${req.canceledUserNameShort}`}
                                </span>
                                <OrderTeamLeaderLine order={req} />
                            </div>
                            <OrderActionManager order={req} currentUser={currentUser ?? null} onSuccess={onSuccess} onEdit={onEdit} />
                        </div>

                        <div className="mt-2 pl-[31px] flex flex-col gap-1.5 text-left">
                            {req.cancelReasonDescription && (
                                <span className="text-[10px] text-slate-500 dark:text-slate-400 leading-tight truncate" title={req.cancelReasonDescription}>
                                    {req.cancelReasonDescription}
                                </span>
                            )}
                            {req.cancelComments && (
                                <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug line-clamp-3" title={req.cancelComments}>
                                    "{req.cancelComments}"
                                </p>
                            )}
                        </div>
                    </div>
                ) : (
                    <div className="flex items-center gap-2.5 mt-2">
                        <div
                            className={`w-10 h-10 shrink-0 rounded-lg flex items-center justify-center shadow-sm ${statusCfg.bgColor}`}
                        >
                            <span
                                className={`material-symbols-outlined text-xl ${statusCfg.color}`}
                            >
                                {statusCfg.icon}
                            </span>
                        </div>
                        <div className="flex flex-col flex-1">
                            <span className="text-xs font-black text-slate-900 dark:text-white uppercase tracking-tight">{req.statusDescription || (req as any).status_description || (req as any).status_name || 'Status'}<SuspendedReason order={req} /></span>
                            <span className="text-xs font-bold text-slate-400">{formatDateTime(req.statusAt || (req as any).status_at)}</span>
                            <OrderTeamLeaderLine order={req} />
                        </div>
                        <OrderActionManager order={req} currentUser={currentUser ?? null} onSuccess={onSuccess} onEdit={onEdit} />
                    </div>
                )}
            </div>

            {/* Start Visit Button */}
            {onStartVisit && (
                <button
                    onClick={(e) => {
                        e.stopPropagation();
                        if (!isStartingVisit) onStartVisit();
                    }}
                    disabled={isStartingVisit}
                    className={`w-full mt-4 py-3.5 text-white font-black text-sm uppercase tracking-widest rounded-xl transition-all shadow-lg flex items-center justify-center gap-2 ${isStartingVisit
                        ? 'bg-slate-400 cursor-wait'
                        : 'bg-red-600 hover:bg-red-700 active:bg-red-800 active:scale-[0.98] hover:shadow-xl'
                        }`}
                >
                    {isStartingVisit ? (
                        <>
                            <Loading size="xs" />
                            <span>INICIANDO...</span>
                        </>
                    ) : (
                        <>
                            <span className="material-symbols-outlined text-xl">play_circle</span>
                            INICIAR VISITA
                        </>
                    )}
                </button>
            )}
            {/* Transfer Visit Button (visita em andamento em outra OS — D10) */}
            {onTransferVisit && (
                <button
                    onClick={(e) => {
                        e.stopPropagation();
                        if (!isTransferring) onTransferVisit();
                    }}
                    disabled={isTransferring}
                    className={`w-full mt-4 py-3.5 font-black text-sm uppercase tracking-widest rounded-xl transition-all shadow-lg flex items-center justify-center gap-2 ${isTransferring
                        ? 'bg-slate-400 text-white cursor-wait'
                        : 'bg-amber-500 text-black hover:bg-amber-600 active:bg-amber-700 active:scale-[0.98] hover:shadow-xl'
                        }`}
                >
                    {isTransferring ? (
                        <>
                            <Loading size="xs" />
                            <span>TRANSFERINDO...</span>
                        </>
                    ) : (
                        <>
                            <span className="material-symbols-outlined text-xl">swap_horiz</span>
                            TRANSFERIR VISITA
                        </>
                    )}
                </button>
            )}
            {/* Photo Viewer */}
            {showViewer && (
                <div onClick={(e) => e.stopPropagation()}>
                    <PhotoViewer
                        images={imageUrls}
                        initialIndex={viewerIndex}
                        onClose={() => setShowViewer(false)}
                    />
                </div>
            )}
        </Card>
    );
};
