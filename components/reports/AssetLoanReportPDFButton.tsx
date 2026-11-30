import React, { useState } from 'react';
import { pdf } from '@react-pdf/renderer';
import { PDFButton } from '../ui/PDFButton';
import { AssetLoanReportDocument } from './AssetLoanReportDocument';
import { AssetLoan, Asset } from '../../types';
import { ChecklistItemState } from '../assetLoans/AssetLoanChecklistForm';
import { getLogoBase64, addWhiteBackgroundToImage } from '../../utils/PdfImageUtils';
import { dataService } from '../../services/dataService';
import { loadJobDirectory } from '../../services/companies/jobDirectory';
import { jobOfUser } from '../../utils/companyJobs';
import { imgproxyService } from '../../services/media/imgproxyService';
import { FileUtils } from '../../utils/FileUtils';
import { toast } from 'sonner';
import { getRecordTypeConfig, isSingleInspection } from '../assetLoans/assetLoanRecordTypes';

const imgToBase64 = (url: string): Promise<string | null> =>
    new Promise((resolve) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
            try {
                const canvas = document.createElement('canvas');
                canvas.width = img.naturalWidth;
                canvas.height = img.naturalHeight;
                const ctx = canvas.getContext('2d');
                if (!ctx) { resolve(null); return; }
                ctx.drawImage(img, 0, 0);
                resolve(canvas.toDataURL('image/png'));
            } catch { resolve(null); }
        };
        img.onerror = () => resolve(null);
        img.src = url;
    });

/**
 * Foto do checklist → quadrado (contain) já no canvas: a foto inteira, centralizada,
 * com fundo claro no espaço que sobra. O PDF desenha cada foto num quadro fixo e a
 * @react-pdf/renderer não respeita objectFit aqui — sem isto fotos em pé ou
 * quadradas saíam esticadas. JPEG 400 px também deixa o PDF bem menor.
 */
const PHOTO_BOX_PX = 400;
const photoToSquareBase64 = (url: string): Promise<string | null> =>
    new Promise((resolve) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
            try {
                const w = img.naturalWidth, h = img.naturalHeight;
                if (!w || !h) { resolve(null); return; }
                const canvas = document.createElement('canvas');
                canvas.width = PHOTO_BOX_PX;
                canvas.height = PHOTO_BOX_PX;
                const ctx = canvas.getContext('2d');
                if (!ctx) { resolve(null); return; }
                ctx.fillStyle = '#f8fafc';
                ctx.fillRect(0, 0, PHOTO_BOX_PX, PHOTO_BOX_PX);
                const scale = Math.min(PHOTO_BOX_PX / w, PHOTO_BOX_PX / h);
                const dw = w * scale, dh = h * scale;
                ctx.imageSmoothingQuality = 'high';
                ctx.drawImage(img, (PHOTO_BOX_PX - dw) / 2, (PHOTO_BOX_PX - dh) / 2, dw, dh);
                resolve(canvas.toDataURL('image/jpeg', 0.85));
            } catch { resolve(null); }
        };
        img.onerror = () => resolve(null);
        img.src = url;
    });

interface AssetLoanReportPDFButtonProps {
    loan: AssetLoan;
    /**
     * `asset`, `beforeItems` e `afterItems` são opcionais: se faltar algum, o botão
     * carrega sozinho ao clicar (uso nos cards da lista, que não têm o checklist em memória).
     */
    asset?: Asset | null;
    beforeItems?: ChecklistItemState[];
    afterItems?: ChecklistItemState[];
    className?: string;
    /** Só o ícone (quadrado 32×32) — para cards e linhas compactas. */
    iconOnly?: boolean;
}

/** Itens preenchidos de uma fase do registro (before/after = empréstimo; single = recebimento/cedência). */
const loadPhaseItems = async (loanId: string, phase: 'before' | 'after' | 'single'): Promise<ChecklistItemState[]> => {
    const checklists = await dataService.getAssetLoanChecklists(loanId, phase);
    return Promise.all(checklists.map(async (checklist) => ({
        checklistTypeId: checklist.checklistTypeId,
        checklistDbId: parseInt(checklist.id),
        customItemDescription: checklist.customItemDescription,
        itemDescription: checklist.itemDescription,
        status: checklist.status,
        notes: checklist.notes || '',
        images: await dataService.getAssetLoanChecklistImages(checklist.id),
        pendingImageFiles: [],
        isCustom: !checklist.checklistTypeId,
        isDivergent: checklist.isDivergent,
    })));
};

export const AssetLoanReportPDFButton: React.FC<AssetLoanReportPDFButtonProps> = ({
    loan,
    asset: assetProp,
    beforeItems: beforeItemsProp,
    afterItems: afterItemsProp,
    className = '',
    iconOnly = false,
}) => {
    const [isGenerating, setIsGenerating] = useState(false);

    const handleGeneratePDF = async (e: React.MouseEvent) => {
        e.stopPropagation();
        if (isGenerating) return;

        setIsGenerating(true);
        const typeLabel = getRecordTypeConfig(loan.recordType).label;
        const toastId = toast.loading(`Gerando PDF (${typeLabel.toLowerCase()})...`, { position: 'top-center' });

        try {
            await new Promise(resolve => setTimeout(resolve, 100));

            // Sem dados em memória (card da lista): busca o ativo e o checklist agora.
            const single = isSingleInspection(loan.recordType);
            const [asset, beforeItems, afterItems] = await Promise.all([
                assetProp !== undefined ? assetProp : dataService.getAssetById(loan.assetId),
                beforeItemsProp ?? loadPhaseItems(loan.id, single ? 'single' : 'before'),
                afterItemsProp ?? (single ? Promise.resolve([] as ChecklistItemState[]) : loadPhaseItems(loan.id, 'after')),
            ]);

            const [logoBase64] = await Promise.all([getLogoBase64()]);

            let signatureDeliveryBase64: string | undefined;
            let signatureReturnBase64: string | undefined;
            let signatureRecipientBase64: string | undefined;

            if (loan.signatureDeliveryPath && loan.signatureDeliveryName) {
                const rawUrl = dataService.getSignatureUrl(loan.signatureDeliveryPath, loan.signatureDeliveryName);
                if (rawUrl) {
                    const url = imgproxyService.generateUrl(rawUrl, { width: 400, height: 200, resize: 'fit', format: 'png' });
                    try {
                        const b64 = await imgToBase64(url);
                        if (b64) {
                            signatureDeliveryBase64 = await addWhiteBackgroundToImage(b64);
                        }
                    } catch (e) {
                        console.warn('Erro ao carregar assinatura de entrega:', e);
                    }
                }
            }
            if (loan.recordType === 'cedencia' && loan.signatureRecipientPath && loan.signatureRecipientName) {
                const rawUrl = dataService.getSignatureUrl(loan.signatureRecipientPath, loan.signatureRecipientName);
                if (rawUrl) {
                    const url = imgproxyService.generateUrl(rawUrl, { width: 400, height: 200, resize: 'fit', format: 'png' });
                    try {
                        const b64 = await imgToBase64(url);
                        if (b64) {
                            signatureRecipientBase64 = await addWhiteBackgroundToImage(b64);
                        }
                    } catch (e) {
                        console.warn('Erro ao carregar assinatura de quem recebe:', e);
                    }
                }
            }
            if (!isSingleInspection(loan.recordType) && loan.signatureReturnPath && loan.signatureReturnName) {
                const rawUrl = dataService.getSignatureUrl(loan.signatureReturnPath, loan.signatureReturnName);
                if (rawUrl) {
                    const url = imgproxyService.generateUrl(rawUrl, { width: 400, height: 200, resize: 'fit', format: 'png' });
                    try {
                        const b64 = await imgToBase64(url);
                        if (b64) {
                            signatureReturnBase64 = await addWhiteBackgroundToImage(b64);
                        }
                    } catch (e) {
                        console.warn('Erro ao carregar assinatura de devolução:', e);
                    }
                }
            }

            // Convert checklist images to base64
            const convertItemsImages = async (items: ChecklistItemState[]): Promise<ChecklistItemState[]> => {
                return Promise.all(items.map(async (item) => {
                    if (!item.images || item.images.length === 0) return item;
                    const base64Images = await Promise.all(
                        item.images.map(img => photoToSquareBase64(img.imageUrl))
                    );
                    return {
                        ...item,
                        images: item.images.map((img, idx) => ({
                            ...img,
                            imageUrl: base64Images[idx] || img.imageUrl,
                        })),
                    };
                }));
            };

            const beforeItemsBase64 = await convertItemsImages(beforeItems);
            const afterItemsBase64 = await convertItemsImages(afterItems);

            const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
            const assetCode = asset?.code || 'export';
            const borrower = loan.borrowerName?.replace(/\s+/g, '_') || '';
            const prefix = { loan: 'Emprestimo', receipt: 'Recebimento', cedencia: 'Cedencia' }[loan.recordType] || 'Emprestimo';
            const fileName = `${prefix}_${assetCode}_${borrower}_${timestamp}.pdf`;

            const jobDirectory = await loadJobDirectory();
            const inspectorJobs = {
                delivery: jobOfUser(jobDirectory, loan.inspectorDeliveryUserId)?.code,
                return: jobOfUser(jobDirectory, loan.inspectorReturnUserId)?.code,
            };

            const blob = await pdf(
                <AssetLoanReportDocument
                    loan={loan}
                    asset={asset}
                    beforeItems={beforeItemsBase64}
                    afterItems={afterItemsBase64}
                    logoBase64={logoBase64}
                    signatureDeliveryBase64={signatureDeliveryBase64}
                    signatureReturnBase64={signatureReturnBase64}
                    signatureRecipientBase64={signatureRecipientBase64}
                    inspectorJobs={inspectorJobs}
                />
            ).toBlob();

            await FileUtils.downloadFile(blob, fileName);
            toast.success('O download iniciará em instantes.', { id: toastId });
        } catch (error) {
            console.error('Erro ao gerar PDF do empréstimo:', error);
            toast.error('Ocorreu um erro ao gerar o relatório. Tente novamente.', { id: toastId });
        } finally {
            setIsGenerating(false);
        }
    };

    return (
        <PDFButton
            onClick={handleGeneratePDF}
            loading={isGenerating}
            title={`Baixar relatório (${getRecordTypeConfig(loan.recordType).label})`}
            iconOnly={iconOnly}
            className={className}
        />
    );
};
