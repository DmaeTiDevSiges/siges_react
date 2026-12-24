import React, { useState, useMemo } from 'react';
import { Order } from '../../types';
import { Card } from '../ui/Card';
import { CompanyAvatar } from '../ui/CompanyAvatar';
import { dataService } from '../../services/dataService';
import { PhotoViewer } from '../ui/PhotoViewer';
import { Avatar } from '../ui/Avatar';
import { getPriorityColor, getStatusConfig, getTextColorForBg } from '../../utils/formatters';
import { orderSituation, RecordCardHeader, SituationChip } from '../ui/RecordCardHeader';
import { useAuth } from '../../contexts/AuthContext';
import { useUiVersion } from '../../contexts/UiVersionContext';
import { toast } from 'sonner';

interface ServiceRequestCardListItemProps {
    order: Order;
    onClick?: () => void;
    isFollowed?: boolean;
    onToggleFollow?: (e: React.MouseEvent) => void;
    showSyncStatusButton?: boolean;
    onStatusSynced?: () => void;
}

export const ServiceRequestCardListItem: React.FC<ServiceRequestCardListItemProps> = ({ order: req, onClick, isFollowed, onToggleFollow, showSyncStatusButton = false, onStatusSynced }) => {
    const [expanded, setExpanded] = useState(false);
    const { currentUser } = useAuth();
    const isSuperAdmin = currentUser?.isAdminSuper === true;
    const [isSyncingStatus, setIsSyncingStatus] = useState(false);
    const statusCfg = getStatusConfig(req.statusId);
    const { isV2 } = useUiVersion();
    const situation = orderSituation(req.statusId);
    
    // Parse date for Badge (Day.Month.Year - No padding based on image Step 1020)
    const parseDate = (dateStr?: string) => {
        if (!dateStr) return { day: '21', month: '1', year: '2026' };
        const date = new Date(dateStr);
        const day = date.getDate().toString();
        const month = (date.getMonth() + 1).toString();
        const year = date.getFullYear().toString();
        return { day, month, year };
    };

    // Format date for Grid (dd/mm/aaaa HH:mm h)
    const formatGridDate = (dateStr?: string) => {
        if (!dateStr) return '';
        const date = new Date(dateStr);
        const day = date.getDate().toString().padStart(2, '0');
        const month = (date.getMonth() + 1).toString().padStart(2, '0');
        const year = date.getFullYear();
        const hours = date.getHours().toString().padStart(2, '0');
        const minutes = date.getMinutes().toString().padStart(2, '0');
        return `${day}/${month}/${year} ${hours}:${minutes} h`;
    };

    // Calculate relative time (e.g. "Há 2 horas")
    const getRelativeTime = (dateStr?: string) => {
        if (!dateStr) return 'Sem data';
        const date = new Date(dateStr);
        if (isNaN(date.getTime())) return 'Data inv.';

        const now = new Date();
        const diffInSeconds = Math.floor((now.getTime() - date.getTime()) / 1000);

        if (diffInSeconds < 60) return 'Há instantes';
        const diffInMinutes = Math.floor(diffInSeconds / 60);
        if (diffInMinutes < 60) return `Há ${diffInMinutes}m`;
        const diffInHours = Math.floor(diffInMinutes / 60);
        if (diffInHours < 24) return `Há ${diffInHours}h`;
        const diffInDays = Math.floor(diffInHours / 24);
        return `Há ${diffInDays} dias`;
    };

    const { day, month, year } = parseDate(req.requestedAt);

    const [showViewer, setShowViewer] = useState(false);
    const [viewerIndex, setViewerIndex] = useState(0);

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
        const folderPath = req.imgFilePath || (req.companyId && req.id ? `companies/${req.companyId}/orders/${req.id}/images` : null);

        if (!folderPath) return [];

        return files.map(filename =>
            dataService.getPublicImageUrl(
                folderPath,
                filename,
                { width: 400, height: 400, resize: 'cover' }
            ) || ''
        ).filter(url => url !== '');
    }, [req.imgFilesNames, (req as any).img_files_names, req.images, req.imgFilePath, req.companyId, req.id]);

    const handleImageClick = (e: React.MouseEvent, index: number) => {
        e.stopPropagation(); // Avoid opening detail
        setViewerIndex(index);
        setShowViewer(true);
    };

    const handleSyncStatus = async (e: React.MouseEvent) => {
        e.stopPropagation();
        if (isSyncingStatus) return;
        setIsSyncingStatus(true);
        try {
            await dataService.updateServiceRequestStatus(String(req.id));
            toast.success('Situação da SS recalculada pelas OSs');
            onStatusSynced?.();
        } catch (err) {
            console.error('Erro ao recalc. situação da SS:', err);
            toast.error('Falha ao atualizar situação da SS');
        } finally {
            setIsSyncingStatus(false);
        }
    };

    return (
        <Card
            id={`service-request-${req.id}`}
            onClick={onClick}
            className="rounded-[12px]! p-4 hover:shadow-xl active:scale-[0.98] transition-all cursor-pointer group relative overflow-visible h-full flex flex-col"
        >
            {/* Header with Date Badge and Company Logo */}
            {isV2 ? (
                <div className="mb-3">
                    <RecordCardHeader
                        mask={req.orderMask}
                        types={['SS', req.typeCode].filter(Boolean).join(' ')}
                        priorityCode={req.priorityCode}
                        priorityColor={req.priorityColor}
                        actions={<>
                            {imageUrls.length > 0 && (
                                <span role="img" aria-label="Tem fotos" title="Tem fotos" className="material-symbols-outlined text-[24px] text-fg-muted">image</span>
                            )}
                            {onToggleFollow && (
                                <button
                                    type="button"
                                    aria-label={isFollowed ? 'Deixar de seguir' : 'Seguir'}
                                    aria-pressed={!!isFollowed}
                                    onClick={(e) => { e.stopPropagation(); onToggleFollow(e); }}
                                    className={`flex h-11 w-11 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-surface-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${isFollowed ? 'text-yellow-500' : 'text-fg-muted'}`}
                                >
                                    <span
                                        key={isFollowed ? 'followed' : 'unfollowed'}
                                        aria-hidden="true"
                                        className={`material-symbols-outlined text-[28px] ${isFollowed ? 'animate-star-pop' : ''}`}
                                        style={{ fontVariationSettings: isFollowed ? "'FILL' 1" : "'FILL' 0" }}
                                    >
                                        star
                                    </span>
                                </button>
                            )}
                        </>}
                    >
                        {situation && <SituationChip subject="SS" isOwnSubject situation={situation} description={req.statusDescription} />}
                    </RecordCardHeader>
                </div>
            ) : (
            <div className="flex justify-between items-start mb-3">
                {/* Date Badge - Priority Color */}
                <div
                    className={`flex flex-col px-4 py-2.5 rounded-[14px] ${getTextColorForBg(getPriorityColor(req.priorityColor || req.priorityCode))} shadow-md min-w-[120px]`}
                    style={{ backgroundColor: getPriorityColor(req.priorityColor || req.priorityCode) }}
                >
                    <span className="text-[20px] font-black leading-none mb-1">{req.orderMask || 'OS'}</span>
                    <div className="flex justify-between items-center w-full gap-2">
                        <span className="text-[9px] font-bold opacity-90 uppercase tracking-tighter">SS {req.typeCode || 'N/I'}</span>
                        <span className="text-[9px] font-black opacity-80">{req.priorityCode || 'AT'}</span>
                    </div>
                </div>

                <div className="flex items-center gap-2">
                    {imageUrls.length > 0 && (
                        <span
                            className="material-symbols-outlined text-green-400"
                            style={{ fontSize: '48px', fontVariationSettings: "'FILL' 1" }}
                        >
                            image
                        </span>
                    )}
                    <button aria-label={isFollowed ? 'Deixar de seguir' : 'Seguir'} aria-pressed={isFollowed}
                        className={`transition-all active:scale-90 ${isFollowed ? 'text-yellow-400' : 'text-slate-300 hover:text-yellow-400'}`}
                        onClick={(e) => {
                            e.stopPropagation();
                            if (onToggleFollow) onToggleFollow(e);
                        }}
                    >
                        <span
                            key={isFollowed ? 'followed' : 'unfollowed'}
                            className={`material-symbols-outlined ${isFollowed ? 'animate-star-pop' : ''}`}
                            style={{
                                fontSize: '48px',
                                fontVariationSettings: isFollowed ? "'FILL' 1" : "'FILL' 0"
                            }}
                        >
                            star
                        </span>
                    </button>
                </div>
            </div>
            )}

            {/* Client Name */}
            {req.clientName && (
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-0 leading-none">{req.clientName}</p>
            )}

            {/* Title */}
            <h3 className="font-black text-slate-900 dark:text-white text-lg leading-tight mb-0.5 mt-0.5">
                {req.unitDescription || req.typeDescription || 'Sem título'}
            </h3>

            {/* Category / Sector */}
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-0.5 leading-none">
                {req.unitAssetTagDescription
                    ? `${req.unitAssetTagDescription}${req.unitAssetTagSubDescription ? ` / ${req.unitAssetTagSubDescription}` : ''}`
                    : req.typeDescription}
            </p>

            {/* Description */}
            <div className="relative">
                <p className="text-sm text-slate-600 dark:text-slate-400 mb-2 leading-tight line-clamp-3">
                    {req.requestedServices || 'Sem descrição'}
                </p>
                {req.requestedServicesDoc && (
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2 truncate" title={req.requestedServicesDoc}>
                        <span className="font-semibold">Documento:</span> {req.requestedServicesDoc}
                    </p>
                )}
            </div>

            {/* Contact Info Grid */}
            <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 mb-2">
                <div className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    {req.requesterNameShort || req.requesterName || 'Solicitante não identificado'}
                </div>
                <div className="text-xs font-bold text-slate-700 dark:text-slate-300 text-right">
                    {req.requesterTeamCode || (req as any).requester_team_code || ''}
                </div>
                <div className="text-xs font-bold text-slate-500 dark:text-slate-400">
                    {req.requesterPhone || req.phone}
                </div>
                <div className="text-xs font-bold text-slate-500 dark:text-slate-400 text-right flex flex-col">
                    <span>{formatGridDate(req.statusAt || req.requestedAt)}</span>
                    <span className="text-[10px] uppercase text-slate-400 tracking-tight mt-0.5">
                        {getRelativeTime(req.statusAt || req.requestedAt)}
                    </span>
                </div>
            </div>

            {/* Status Badge */}
            <div className={`flex flex-col p-2.5 rounded-xl mt-auto ${statusCfg.bgColor}`}>
                <div className="flex items-center gap-2">
                    {/* Visual novo: a situação já está no topo do cartão. */}
                    {!isV2 && <span className={`material-symbols-outlined text-lg ${statusCfg.color}`}>{statusCfg.icon}</span>}
                    <div className="flex flex-col min-w-0 flex-1">
                        {!isV2 && <span className={`text-xs font-bold ${statusCfg.color}`}>{req.statusDescription || statusCfg.label}</span>}
                        <span className="text-[10px] text-slate-500 dark:text-slate-400">
                            {isV2 && req.statusAt && 'Desde '}{formatGridDate(req.statusAt)}
                            {req.statusId === 7 && req.canceledUserNameShort && ` • ${req.canceledUserNameShort}`}
                        </span>
                    </div>
                    {showSyncStatusButton && isSuperAdmin && (
                        <button
                            type="button"
                            title="Recalcular situação da SS pelas OSs"
                            aria-label="Recalcular situação da SS pelas OSs"
                            onClick={handleSyncStatus}
                            disabled={isSyncingStatus}
                            className="ml-auto w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-primary hover:bg-white/70 dark:hover:bg-slate-700/60 transition-all active:scale-90 disabled:opacity-50 disabled:cursor-wait shrink-0"
                        >
                            <span className={`material-symbols-outlined text-[20px] ${isSyncingStatus ? 'animate-spin' : ''}`}>
                                {isSyncingStatus ? 'progress_activity' : 'sync'}
                            </span>
                        </button>
                    )}
                </div>

                {/* Abaixo da data/hora do cancelamento e user: Motivo e Comentários */}
                {req.statusId === 7 && (req.cancelReasonDescription || req.cancelComments) && (
                    <div className={`mt-2 flex flex-col gap-1.5 text-left ${isV2 ? "" : "pl-[31px]"}`}>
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
                )}
            </div>

            {/* Photo Viewer */}
            {
                showViewer && (
                    <div onClick={(e) => e.stopPropagation()}>
                        <PhotoViewer
                            images={imageUrls}
                            initialIndex={viewerIndex}
                            onClose={() => setShowViewer(false)}
                        />
                    </div>
                )
            }
        </Card >
    );
};

