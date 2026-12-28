/**
 * Confirmação da troca do ativo do relatório: lista o que vai mudar nos dois ativos.
 */
import React from 'react';
import type { OrderVisitAssetSwapSummary } from '../../../../services/orders/visitsService';
import { Button } from '../../../ui/Button';
import { Modal } from '../../../ui/Modal';

interface Props {
    summary: OrderVisitAssetSwapSummary;
    isSwapping: boolean;
    onCancel: () => void;
    onConfirm: () => void;
}

const newAssetChanges = (s: OrderVisitAssetSwapSummary): string[] => [
    'Recebe o relatório, com fotos, comentários e atividades.',
    ...(s.materials > 0 ? [`Recebe ${s.materials} ${s.materials === 1 ? 'material' : 'materiais'}. O estoque não muda.`] : []),
    ...(s.newMoved
        ? ['O cadastro passa para o destino da movimentação.']
        : s.moved ? ['Recebe a movimentação do relatório.'] : []),
    ...(s.newKept ? ['O cadastro não muda, porque a situação dele é mais recente que esta visita.'] : []),
    ...(s.planRemoved ? ['O plano de manutenção sai do relatório, porque é de outro tipo de ativo.'] : []),
];

const oldAssetChanges = (s: OrderVisitAssetSwapSummary): string[] => [
    'Deixa de ter este relatório no histórico.',
    ...(s.oldReverted ? ['O cadastro volta ao local, situação e prioridade de antes da visita.'] : []),
    ...(s.coverRemoved ? ['Fica sem foto de capa, porque ela é deste relatório.'] : []),
];

const Changes: React.FC<{ title: string; asset: string; items: string[] }> = ({ title, asset, items }) => (
    <section className="rounded-2xl bg-surface-2 p-4">
        <h4 className="text-xs font-semibold text-fg-muted">{title}</h4>
        <p className="text-sm font-semibold text-fg">{asset}</p>
        <ul className="mt-2 list-disc space-y-1 pl-4 text-sm text-fg">
            {items.map(item => <li key={item}>{item}</li>)}
        </ul>
    </section>
);

export const AssetReportSwapConfirm: React.FC<Props> = ({ summary, isSwapping, onCancel, onConfirm }) => (
    <Modal isOpen onClose={isSwapping ? () => { } : onCancel} title="Trocar o ativo do relatório" maxWidth="md">
        <div className="space-y-3">
            <Changes title="Ativo certo" asset={summary.newAsset} items={newAssetChanges(summary)} />
            <Changes title="Ativo errado" asset={summary.oldAsset} items={oldAssetChanges(summary)} />
            <div className="grid grid-cols-2 gap-3 pt-2">
                <Button variant="secondary" onClick={onCancel} disabled={isSwapping}>Cancelar</Button>
                <Button onClick={onConfirm} disabled={isSwapping}>{isSwapping ? 'Trocando...' : 'Confirmar troca'}</Button>
            </div>
        </div>
    </Modal>
);
