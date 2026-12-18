import React, { useState } from 'react';
import { attachOriginLines } from '../../utils/launchOrigins';
import { pdf } from '@react-pdf/renderer';
import { toast } from 'sonner';
import { FileUtils } from '../../utils/FileUtils';
import { withServiceInvoiceNumbers } from '../../utils/serviceInvoices';
import { dataService } from '../../services/dataService';
import { VisitReportDocument, VisitReportData } from './VisitReportDocument';
import { urlsToBase64, getLogoBase64, addWhiteBackgroundToImage } from '../../utils/PdfImageUtils';
import { imgproxyService } from '../../services/media/imgproxyService';
import { PDFButton } from '../ui/PDFButton';
import { HiOutlineDotsCircleHorizontal } from 'react-icons/hi';
import { getBrazilDateInputValue } from '../../utils/formatters';
import { buildReportChat } from '../../utils/visitReportChat';
import { buildVisitReportJobs } from '../../utils/visitReportJobs';
import { loadCompletedAlerts } from '../../utils/visitReportAlerts';
import { loadJobDirectory } from '../../services/companies/jobDirectory';
import { withTransportCost, withTransportLines } from '../../utils/vehicleCostPerKm';



interface VisitReportPDFButtonProps {
    visitId: string;
    visitMask?: string;
    className?: string;
    /** Compact icon-only variant (for card action area) */
    compact?: boolean;
    /** Action style (pill, dark) */
    variant?: 'default' | 'action';
    /** Custom label text */
    label?: string;
}

/**
 * Fetches all data for a visit and generates a professional PDF report.
 */
export const VisitReportPDFButton = ({
    visitId,
    visitMask,
    className = '',
    compact = false,
    variant = 'default',
    label,
}: VisitReportPDFButtonProps) => {
    const [loading, setLoading] = useState(false);

    const handleExport = async () => {
        if (loading) return;
        setLoading(true);
        const toastId = toast.loading('Gerando relatório da visita…');

        try {
            // 1. Fetch all data in parallel
            const [visit, team, vehicles, assets, services, allActivities, allMaterials, chat, approvals, transport, invoiceNumbers] = await Promise.all([
                dataService.getActiveOrderVisit(visitId),
                dataService.getOrderVisitTeam(visitId),
                dataService.getOrderVisitVehicles(visitId),
                dataService.getOrderVisitAssets(visitId),
                dataService.getOrderVisitServices(visitId),
                dataService.getOrderVisitAssetsActivitiesByVisit(visitId),
                dataService.getOrderVisitAssetsMaterialsByVisit(visitId),
                // Chat é complemento: sem ele (ex.: offline) o relatório sai mesmo assim.
                dataService.getVisitChatMessages(visitId).catch(() => []),
                // Sem a leitura o quadro de aprovações sai sem cargos.
                dataService.getOrderVisitApprovalJobs(visitId).catch(() => null),
                dataService.getVisitsTransportCosts([visitId]),
                // Sem a leitura (ex.: offline) o relatório sai sem o número da NF de serviço.
                dataService.getVisitServiceInvoiceNumbers(visitId).catch(() => ({} as Record<string, string>)),
            ]);

            if (!visit) {
                toast.error('Visita não encontrada.', { id: toastId });
                return;
            }

            // 2. Fetch all unique maintenance plans mentioned in assets OR activities
            const activitiesPlanIds = (allActivities || []).map(a => a.maintenancePlanId).filter(Boolean);
            const assetPlanIds = (assets || []).map(a => a.maintenancePlanId).filter(Boolean);
            const uniquePlanIds = Array.from(new Set([...activitiesPlanIds, ...assetPlanIds])) as string[];

            const planMetaMap: Record<string, any> = {};
            const planNodesMap: Record<string, any> = {};
            const planFullStructureMap: Record<string, any[]> = {};

            await Promise.all(uniquePlanIds.map(async (planId) => {
                try {
                    const [plan, sections] = await Promise.all([
                        dataService.getMaintenancePlanById(planId),
                        dataService.getMaintenancePlanSections(planId)
                    ]);
                    
                    if (plan) planMetaMap[planId] = plan;

                    const sectionActivitiesPromises = sections.map(s => dataService.getMaintenancePlanSectionActivities(s.id));
                    const sectionActivitiesResults = await Promise.all(sectionActivitiesPromises);

                    const allPlanActivities: any[] = [];
                    sections.forEach((s, idx) => {
                        const actsInSec = sectionActivitiesResults[idx];
                        actsInSec.forEach((act: any) => {
                            const key = `${planId}_${act.activityId}`;
                            const node = {
                                sectionDescription: s.description,
                                sectionOrder: s.orderIndex,
                                activityOrder: act.orderIndex,
                                activityId: act.activityId,
                                activityDescription: act.activityDescription || act.description,
                                activityCode: act.activityCode,
                                commentsDefault: act.commentsDefault
                            };
                            planNodesMap[key] = node;
                            allPlanActivities.push(node);
                        });
                    });
                    planFullStructureMap[planId] = allPlanActivities;
                } catch (e) {
                    console.error('Error fetching plan structure for PDF:', e);
                }
            }));

            // Group activities by asset, ensuring ALL plan activities are listed if a plan is assigned
            const activitiesByAssetId: Record<string, any[]> = {};
            
            assets.forEach(asset => {
                const assetId = asset.id;
                const planId = asset.maintenancePlanId;
                
                // 1. Get current responses for this asset
                const currentResponses = (allActivities || []).filter(a => a.orderVisitAssetId === assetId);
                const responsesMap = new Map<string, any>(currentResponses.map(r => [r.activityId, r]));

                // 2. Build the final activities array for this asset
                if (planId && planFullStructureMap[planId]) {
                    // Start with the full plan structure
                    const structure = planFullStructureMap[planId];
                    activitiesByAssetId[assetId] = structure.map(node => {
                        const response = responsesMap.get(node.activityId);
                        return {
                            ...node,
                            status: response ? response.status : null,
                            comments: response ? (response.comments || '') : (node.commentsDefault || ''),
                            imgFilePath: response?.imgFilePath,
                            imgFilesNames: response?.imgFilesNames || [],
                            maintenancePlanId: planId
                        };
                    });
                    

                } else {
                    // No plan assigned, just show all manual activities
                    activitiesByAssetId[assetId] = currentResponses.map(r => {
                        const key = `${r.maintenancePlanId}_${r.activityId}`;
                        const node = planNodesMap[key];
                        return {
                            ...r,
                            sectionDescription: node?.sectionDescription || 'Atividades',
                            sectionOrder: node?.sectionOrder || 999,
                            activityOrder: node?.activityOrder || 999
                        };
                    });
                }

                // Sort by section and activity order
                activitiesByAssetId[assetId].sort((a: any, b: any) => {
                    if (a.sectionOrder !== b.sectionOrder) return a.sectionOrder - b.sectionOrder;
                    return (a.activityOrder || 0) - (b.activityOrder || 0);
                });
            });

            // Fornecedor e NF de cada material (compra direta).
            const materialsWithOrigin = await attachOriginLines(allMaterials || [], ids => dataService.getLaunchOrigins(ids));
            const materialsByAssetId = materialsWithOrigin.reduce((acc: any, mat) => {
                const assetId = mat.orderVisitAssetId;
                if (!acc[assetId]) acc[assetId] = [];
                acc[assetId].push(mat);
                return acc;
            }, {});

            const alertsByAssetId = await loadCompletedAlerts(assets, id => dataService.getAssetAlerts(id));

            // Join data for report
            const assetsWithDetails = assets.map(a => ({
                ...a,
                activities: activitiesByAssetId[a.id] || [],
                materials: materialsByAssetId[a.id] || [],
                completedAlerts: alertsByAssetId[a.id] || []
            }));

            // 3. Build report data object
            const jobDirectory = await loadJobDirectory();
            const jobs = buildVisitReportJobs({ visit, team: team || [], approvals, directory: jobDirectory });

            const costs = withTransportCost(
                { vehiclesValue: visit.vehiclesValue, totalValue: visit.totalValue }, transport[visitId]
            );

            const reportData: VisitReportData = {
                chatMessages: buildReportChat(chat),
                visit: {
                    id: visit.id,
                    ovMask: visit.ovMask,
                    orderMask: visit.orderMask,
                    ovStatusId: visit.ovStatusId,
                    statusDescription: visit.statusDescription,
                    processingDescription: visit.processingDescription,
                    ovStartedAt: visit.ovStartedAt,
                    ovEndedAt: visit.ovEndedAt,
                    ovDurationHours: visit.ovDurationHours,
                    ovComments: visit.ovComments,
                    teamLeaderName: visit.teamLeaderName,
                    priority: visit.priorityDescription || visit.priorityCode || 'NORMAL',
                    requesterName: visit.oRequesterName || visit.clientName,
                    contactPhone: visit.oRequesterPhone || '—',
                    sectorDescription: visit.assetTagDescription,
                    unitDescription: visit.unitDescription,
                    systemDescription: visit.systemDescription,
                    clientName: visit.clientName,
                    assetTagDescription: visit.assetTagDescription,
                    assetTagSubDescription: visit.assetTagSubDescription,
                    requestedServices: visit.requestedServices,
                    contractDescription: visit.contractDescription,
                    object: visit.contractObject,
                    planDescription: visit.planDescription,
                    teamCode: visit.teamCode,
                    reason: visit.oReasonDescription,
                    cause: visit.oCauseDescription,
                    observation: visit.observation || visit.ovComments,
                    servicesValue: visit.servicesValue,
                    materialsValue: visit.materialsValue,
                    vehiclesValue: costs.vehiclesValue,
                    totalValue: costs.totalValue,
                    ovAssetsAmount: visit.ovAssetsAmount,
                    reportedAt: visit.reportedAt,
                    reportedUserNameShort: visit.reportedUserNameShort,
                    revisedAt: visit.revisedAt,
                    revisedUserNameShort: visit.revisedUserNameShort,
                    disapprovedAt: visit.disapprovedAt,
                    disapprovedUserNameShort: visit.disapprovedUserNameShort,
                    approvedAt: visit.approvedAt,
                    approvedUserNameShort: visit.approvedUserNameShort,
                    approvedFiledAt: visit.approvedFiledAt,
                    approvedFiledUserNameShort: visit.approvedFiledUserNameShort,
                    costsApprovedAt: visit.ovCostsStatus === 'approved' ? visit.ovCostsApprovedAt ?? undefined : undefined,
                    costsApprovedUserNameShort: visit.ovCostsStatus === 'approved' ? visit.ovCostsApprovedUserNameShort ?? undefined : undefined,
                    ...jobs.approvals,
                    leaderName: jobs.leader.signerName,
                    leaderJobCode: jobs.leader.signerJobCode,
                    signatureLeaderUrl: visit.ovSignatureLeaderPath,
                    signatureLeaderName: visit.ovSignatureLeaderName,
                    signatureLeaderAt: visit.ovSignatureLeaderAt,
                    signatureRequesterUrl: visit.ovSignatureRequesterPath,
                    signatureRequesterName: visit.ovSignatureRequesterName,
                    signatureRequesterAt: visit.ovSignatureRequesterAt,
                },
                team: jobs.team,
                vehicles: withTransportLines(vehicles || [], transport[visitId]),
                services: withServiceInvoiceNumbers((services || []).map(s => ({
                    id: s.id,
                    serviceDescription: s.serviceDescription,
                    serviceCode: s.serviceCode,
                    amount: s.amount,
                    serviceUnit: s.serviceUnit,
                    valueUnit: s.valueUnit,
                    discount: s.discount,
                    valueTotal: s.valueTotal,
                    comments: s.comments
                })), invoiceNumbers),
                assets: (assetsWithDetails || []).map((a: any) => ({
                    id: a.id,
                    code: a.code,
                    description: a.description,
                    brand: a.brand,
                    model: a.model,
                    serial: a.serial,
                    location: a.location,
                    beforeUnitDescription: a.beforeUnitDescription,
                    afterUnitDescription: a.afterUnitDescription,
                    beforeStatusDescription: a.beforeStatusDescription,
                    afterStatusDescription: a.afterStatusDescription,
                    beforeTagDescription: a.beforeTagDescription,
                    afterTagDescription: a.afterTagDescription,
                    beforeTagSubDescription: a.beforeTagSubDescription,
                    afterTagSubDescription: a.afterTagSubDescription,
                    beforeTagSubLocationCode: a.beforeTagSubLocationCode,
                    afterTagSubLocationCode: a.afterTagSubLocationCode,
                    beforeComments: a.beforeComments,
                    afterComments: a.afterComments,
                    isMoved: a.isMoved,
                    hasRecorder: a.hasRecorder,
                    beforeRecorder: a.beforeRecorder,
                    afterRecorder: a.afterRecorder,
                    completedAlerts: a.completedAlerts,
                    movedComments: a.movedComments,
                    processingId: a.processingId,
                    maintenancePlanId: (a.maintenancePlanId && a.maintenancePlanId !== '0' && a.maintenancePlanId !== 'null' && a.maintenancePlanId.trim() !== '') ? a.maintenancePlanId : undefined,
                    maintenancePlanName: planMetaMap[a.maintenancePlanId]?.description,
                    maintenancePlanCode: planMetaMap[a.maintenancePlanId]?.code,
                    maintenancePlanProgress: a.maintenancePlanProgress,
                    activitiesDescription: a.activitiesDescription,
                    initialPhotoUrls: a.initialPhotoUrls ?? [],
                    finalPhotoUrls: a.finalPhotoUrls ?? [],
                    activities: (a.activities ?? []).map((act: any) => ({
                        activityId: act.activityId,
                        activityDescription: act.activityDescription,
                        activityCode: act.activityCode,
                        status: act.status,
                        comments: act.comments,
                        imgFilePath: act.imgFilePath,
                        imgFilesNames: act.imgFilesNames || [],
                        sectionDescription: act.sectionDescription,
                        sectionOrder: act.sectionOrder,
                        activityOrder: act.activityOrder
                    })),
                    materials: (a.materials ?? []).map((m: any) => ({
                        description: m.materialDescription || m.description,
                        code: m.materialCode || m.code,
                        amount: m.amount,
                        unit: m.materialUnit || m.unit,
                        valueUnit: m.valueUnit,
                        discount: m.discount,
                        valueTotal: m.valueTotal,
                        comments: m.comments,
                        originLines: m.originLines,
                    })),
                })),
            };

            // 4. Pre-fetch all images as base64 for PDF compatibility
            toast.loading('Carregando imagens…', { id: toastId });
            const logoBase64 = await getLogoBase64();

            const assetsWithBase64 = await Promise.all(
                reportData.assets.map(async (a) => {
                    const pdfImageOptions = { width: 75, height: 75, resize: 'fill' as const, format: 'jpeg' as const, quality: 90 };
                    const thumbOptions = { width: 80, height: 60, resize: 'fill' as const, format: 'jpeg' as const, quality: 80 };

                    // Asset main images — imgproxy 'fill' crops to exact 75x75
                    const initialProxied = (a.initialPhotoUrls ?? []).filter(Boolean).map(url => 
                        imgproxyService.generateUrl(url as string, pdfImageOptions)
                    );
                    const finalProxied = (a.finalPhotoUrls ?? []).filter(Boolean).map(url => 
                        imgproxyService.generateUrl(url as string, pdfImageOptions)
                    );

                    // Activity images — imgproxy 'fill' crops to exact 80x60
                    const activitiesWithImages = await Promise.all((a.activities || []).map(async (act: any) => {
                        if (!act.imgFilesNames || act.imgFilesNames.length === 0) return act;
                        
                        const folderPath = act.imgFilePath || `checklist/${a.id}/${act.activityId}`;
                        const photoUrls = act.imgFilesNames.map((fileName: string) => 
                            imgproxyService.generateUrl(`s3://siges/${folderPath}/${fileName}`, thumbOptions)
                        );
                        
                        try {
                            const photosBase64 = await urlsToBase64(photoUrls);
                            return { ...act, photosBase64 };
                        } catch (e) {
                            console.warn('Error loading activity photos for PDF:', e);
                            return { ...act, photosBase64: [] };
                        }
                    }));

                    return {
                        ...a,
                        initialPhotoUrls: await urlsToBase64(initialProxied),
                        finalPhotoUrls: await urlsToBase64(finalProxied),
                        activities: activitiesWithImages
                    };
                })
            );

            // Signatures processing
            const leaderSigUrl = reportData.visit.signatureLeaderUrl && reportData.visit.signatureLeaderName 
                ? imgproxyService.generateUrl(`s3://siges/${reportData.visit.signatureLeaderUrl}/${reportData.visit.signatureLeaderName}`, { width: 400, height: 200, resize: 'fit', format: 'png' }) 
                : null;
            const requesterSigUrl = reportData.visit.signatureRequesterUrl && reportData.visit.signatureRequesterName 
                ? imgproxyService.generateUrl(`s3://siges/${reportData.visit.signatureRequesterUrl}/${reportData.visit.signatureRequesterName}`, { width: 400, height: 200, resize: 'fit', format: 'png' }) 
                : null;

            const sigUrlsToFetch = [leaderSigUrl, requesterSigUrl].filter(Boolean) as string[];
            const sigBase64s = sigUrlsToFetch.length > 0 ? await urlsToBase64(sigUrlsToFetch) : [];

            let sigBase64Idx = 0;
            // Adicionar fundo branco nas assinaturas para evitar transparência
            const leaderSigBase64 = leaderSigUrl ? sigBase64s[sigBase64Idx++] : undefined;
            const requesterSigBase64 = requesterSigUrl ? sigBase64s[sigBase64Idx++] : undefined;
            
            const finalSignatureLeaderUrl = leaderSigBase64 ? await addWhiteBackgroundToImage(leaderSigBase64) : undefined;
            const finalSignatureRequesterUrl = requesterSigBase64 ? await addWhiteBackgroundToImage(requesterSigBase64) : undefined;

            const reportDataWithBase64: VisitReportData = {
                ...reportData,
                logoBase64,
                assets: assetsWithBase64,
                visit: {
                    ...reportData.visit,
                    signatureLeaderUrl: finalSignatureLeaderUrl,
                    signatureRequesterUrl: finalSignatureRequesterUrl,
                }
            };

            // 5. Render PDF and download
            toast.loading('Gerando PDF…', { id: toastId });
            const blob = await pdf(<VisitReportDocument data={reportDataWithBase64} />).toBlob();
            const fileName = `visita-${visitMask ?? visitId}-${getBrazilDateInputValue()}.pdf`;
            await FileUtils.downloadFile(blob, fileName);

            toast.success('Relatório gerado com sucesso!', { id: toastId });
        } catch (err) {
            console.error('[VisitReportPDFButton] Error generating PDF:', err);
            toast.error('Erro ao gerar relatório. Tente novamente.', { id: toastId });
        } finally {
            setLoading(false);
        }
    };

    // Botão PDF padrão do app; `compact` = só o ícone.
    const iconOnly = compact && variant !== 'action';
    return (
        <PDFButton
            onClick={handleExport}
            loading={loading}
            label={label || 'PDF'}
            iconOnly={iconOnly}
            title={variant === 'action' ? 'Gerar Relatório PDF' : 'Exportar Relatório PDF da Visita'}
            className={className}
        />
    );
};
