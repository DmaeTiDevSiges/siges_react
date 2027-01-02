import React, { useState, useMemo } from 'react';
import { Order } from '../../types';
import { Card } from '../ui/Card';
import { CompanyAvatar } from '../ui/CompanyAvatar';
import { dataService } from '../../services/dataService';
import { PhotoViewer } from '../ui/PhotoViewer';
import { getPriorityColor, getStatusConfig, getTextColorForBg } from '../../utils/formatters';
import { RECORD_CARD_HOVER, FollowButton, orderSituation, RecordCardHeader, SituationChip } from '../ui/RecordCardHeader';
import { SyncStatusButton } from './SyncStatusButton';
import { situationText } from '../../utils/orderAttention';
import { CardPhotoThumb } from '../orderRequests/CardPhotoThumb';
import { CompanyAvatarGroup } from '../ui/CompanyAvatarGroup';
import { RequesterInfo } from '../orderRequests/RequesterInfo';
import { OrderAge } from '../orderRequests/OrderAge';
import { Button } from '../ui/Button';
import { SuspendedReason } from '../orderRequests/SuspendedReason';
import { useAuth } from '../../contexts/AuthContext';
import { useUiVersion } from '../../contexts/UiVersionContext';

interface ServiceRequestCardListItemProps {
    order: Order;
    onClick?: () => void;
    isFollowed?: boolean;
    onToggleFollow?: (e: React.MouseEvent) => void;
    showSyncStatusButton?: boolean;
    onStatusSynced?: () => void;
    /** Atalho "Gerar OS" na SS não programada (estilo Novo). */
    onGenerateOS?: () => void;
}

export const ServiceRequestCardListItem: React.FC<ServiceRequestCardListItemProps> = ({ order: req, onClick, isFollowed, onToggleFollow, showSyncStatusButton = false, onStatusSynced, onGenerateOS }) => {
    const [expanded, setExpanded] = useState(false);
    const { currentUser } = useAuth();
    const isSuperAdmin = currentUser?.isAdminSuper === true;
    const statusCfg = getStatusConfig(req.statusId);
    const { isV2 } = useUiVersion();
    /** Ainda sem OS: a idade e o atalho ocupam o rodapé, no lugar da situação repetida. */
    const statusId = Number(req.statusId);
    const isUnscheduled = isV2 && statusId === 1;
    const situation = isV2 && !isUnscheduled ? orderSituation(statusId) : null;
    const syncButton = showSyncStatusButton && isSuperAdmin && <SyncStatusButton orderId={String(req.id)} onSynced={onStatusSynced} />;
    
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

    return (
        <Card
            id={`service-request-${req.id}`}
            onClick={onClick}
            className={`rounded-[12px]! p-4 ${RECORD_CARD_HOVER} active:scale-[0.98] transition-all cursor-pointer group relative overflow-visible h-full flex flex-col`}
        >
            {/* Header with Date Badge and Company Logo */}
            {isV2 ? (
                <div className="mb-3">
                    <RecordCardHeader
                        mask={req.orderMask}
                        maskClassName="text-headline text-fg" priorityBelow
                        types={['SS', req.typeCode].filter(Boolean).join(' ')}
                        priorityCode={req.priorityCode}
                        priorityColor={req.priorityColor}
                        actions={<>
                            <CompanyAvatarGroup companies={req.orderCompanies} label="Empresas das OS's" />
                            {onToggleFollow && <FollowButton isFollowed={isFollowed} onToggle={onToggleFollow} />}
                        </>}
                    />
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
                <p className="text-caption text-fg-muted">{req.clientName}</p>
            )}

            {/* Title */}
            <h3 className="text-title text-fg">
                {req.unitDescription || req.typeDescription || 'Sem título'}
            </h3>

            {/* Category / Sector */}
            <p className="text-caption text-fg-muted mb-1">
                {req.unitAssetTagDescription
                    ? `${req.unitAssetTagDescription}${req.unitAssetTagSubDescription ? ` / ${req.unitAssetTagSubDescription}` : ''}`
                    : req.typeDescription}
            </p>

            {/* Description */}
            <div className="mb-2 flex items-start gap-3">
                <p className="min-w-0 flex-1 text-label font-normal text-fg line-clamp-3">
                    {req.requestedServices || 'Sem descrição'}
                </p>
                <CardPhotoThumb images={imageUrls} onOpen={(e) => handleImageClick(e, 0)} />
            </div>
            {req.requestedServicesDoc && (
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2 truncate" title={req.requestedServicesDoc}>
                    <span className="font-semibold">Documento:</span> {req.requestedServicesDoc}
                </p>
            )}

            {/* mt-auto: solicitante e rodapé ficam na parte de baixo do cartão */}
            <RequesterInfo order={req} className="mt-auto mb-2 pt-2" />

            {isUnscheduled && (
                <div className="flex min-h-11 items-center justify-between gap-2 pt-1">
                    <OrderAge date={req.requestedAt} prefix="Aberta" hidePrefix />
                    {onGenerateOS && (
                        <Button size="sm" variant="secondary" className="ml-auto" onClick={(e) => { e.stopPropagation(); onGenerateOS(); }}>Gerar OS</Button>
                    )}
                </div>
            )}

            {/* Situação com a data, motivo do cancelamento e idade: igual ao cartão de OS */}
            {isV2 && !isUnscheduled && (
                <div className="flex flex-col gap-2 pt-1">
                    <ul aria-label="Situação">
                        {situation && <SituationChip
                            subject="SS" isOwnSubject situation={situation}
                            description={situationText(req)}
                            detail={statusId === 6 ? req.suspendedReasonDescription?.trim() || undefined : undefined}
                            trailing={formatGridDate(req.statusAt) || undefined}
                        />}
                    </ul>
                    {statusId === 7 && (req.canceledUserNameShort || req.cancelReasonDescription || req.cancelComments) && (
                        <p className="line-clamp-3 text-caption text-danger-strong">
                            {[req.canceledUserNameShort, req.cancelReasonDescription, req.cancelComments && `"${req.cancelComments}"`].filter(Boolean).join(' · ')}
                        </p>
                    )}
                    {(statusId <= 6 || syncButton) && (
                        <div className="flex min-h-9 items-center justify-between gap-2">
                            {statusId >= 2 && statusId <= 6 && <OrderAge date={req.requestedAt} prefix="Aberta" hidePrefix />}
                            {syncButton}
                        </div>
                    )}
                </div>
            )}

            {/* Status Badge */}
            {!isV2 && <div className={`flex flex-col p-2.5 rounded-xl ${isV2 ? 'bg-surface-2' : statusCfg.bgColor}`}>
                <div className="flex items-center gap-2">
                    {!isV2 && <span className={`material-symbols-outlined text-lg ${statusCfg.color}`}>{statusCfg.icon}</span>}
                    <div className="flex flex-col min-w-0 flex-1">
                        {!isV2 && <span className={`text-xs font-bold ${statusCfg.color}`}>{req.statusDescription || statusCfg.label}<SuspendedReason order={req} /></span>}
                        <span className="text-[10px] text-slate-500 dark:text-slate-400">
                            {isV2 && 'Desde '}<span>{formatGridDate(req.statusAt)}</span>
                            {req.statusId === 7 && req.canceledUserNameShort && ` • ${req.canceledUserNameShort}`}
                        </span>
                    </div>
                    {syncButton}
                </div>

                {/* Abaixo da data/hora do cancelamento e user: Motivo e Comentários */}
                {req.statusId === 7 && (req.cancelReasonDescription || req.cancelComments) && (
                    <div className={`mt-2 ${isV2 ? '' : 'pl-[31px]'} flex flex-col gap-1.5 text-left`}>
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
            </div>}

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

