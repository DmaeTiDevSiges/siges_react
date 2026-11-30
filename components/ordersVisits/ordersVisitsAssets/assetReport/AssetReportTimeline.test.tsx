import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AssetReportTimeline } from './AssetReportTimeline';
import { OvaProcessingLog } from '../../../../types';

const log = (over: Partial<OvaProcessingLog>): OvaProcessingLog => ({
    id: 'l', action: 'report', fromProcessingId: 1, toProcessingId: 2, userId: 'u', userName: 'Ana',
    createdAt: '2026-11-20T10:00:00', ...over,
});

describe('AssetReportTimeline', () => {
    it('marca a etapa atual com aria-current="step"', () => {
        render(<AssetReportTimeline processingId={2} isFiled={false} logs={[]} />);
        const current = document.querySelectorAll('[aria-current="step"]');
        expect(current).toHaveLength(1);
        expect(current[0].textContent).toContain('Reportado');
    });

    it('mostra Rejeitado como desvio na posição de Revisado', () => {
        render(<AssetReportTimeline processingId={4} isFiled={false} logs={[]} />);
        expect(screen.getByText('Rejeitado')).toBeInTheDocument();
        expect(screen.queryByText('Revisado')).not.toBeInTheDocument();
        expect(document.querySelector('[aria-current="step"]')?.textContent).toContain('Rejeitado');
    });

    it('isFiled marca Arquivado como atual', () => {
        render(<AssetReportTimeline processingId={5} isFiled logs={[]} />);
        expect(document.querySelector('[aria-current="step"]')?.textContent).toContain('Arquivado');
    });

    it('sem logs não mostra o bloco de histórico', () => {
        render(<AssetReportTimeline processingId={1} isFiled={false} logs={[]} />);
        expect(screen.queryByText(/Histórico/)).not.toBeInTheDocument();
    });

    it('histórico recolhido mostra a contagem e aberto lista os verbos na ordem', async () => {
        const logs = [
            log({ id: '1', action: 'report', userName: 'Ana' }),
            log({ id: '2', action: 'review', userName: 'Bia' }),
            log({ id: '3', action: 'reject', userName: 'Caio', reasonDescription: 'Fotos ruins', notes: 'refazer' }),
        ];
        render(<AssetReportTimeline processingId={4} isFiled={false} logs={logs} />);
        const toggle = screen.getByRole('button', { name: /Histórico \(3\)/ });
        expect(screen.queryByText(/Reportou/)).not.toBeInTheDocument();
        await userEvent.click(toggle);
        const items = within(screen.getByRole('list', { name: 'Histórico' })).getAllByRole('listitem');
        expect(items).toHaveLength(3);
        expect(items[0]).toHaveTextContent('Reportou');
        expect(items[1]).toHaveTextContent('Revisou');
        expect(items[2]).toHaveTextContent('Rejeitou');
        expect(items[2]).toHaveTextContent('Caio');
        expect(items[2]).toHaveTextContent('Fotos ruins');
        expect(items[2]).toHaveTextContent('refazer');
    });

    it('mostra campos alterados pelo rótulo e mantém chave desconhecida', async () => {
        const logs = [log({ action: 'review_cancelled', changedFields: ['after_comments', 'campo_novo'] })];
        render(<AssetReportTimeline processingId={2} isFiled={false} logs={logs} />);
        await userEvent.click(screen.getByRole('button', { name: /Histórico \(1\)/ }));
        const item = within(screen.getByRole('list', { name: 'Histórico' })).getByRole('listitem');
        expect(item).toHaveTextContent('Cancelou a revisão');
        expect(item).toHaveTextContent('Alterou: Estado final, campo_novo');
        expect(item).not.toHaveTextContent('after_comments');
    });

    it('rótulos do plano e das tags de destino; rótulo repetido aparece uma vez', async () => {
        const logs = [log({
            action: 'review',
            changedFields: ['after_latitude', 'after_longitude', 'after_tag_id', 'after_unit_asset_tag_id', 'maintenance_plan_id', 'maintenance_plan_progress'],
        })];
        render(<AssetReportTimeline processingId={3} isFiled={false} logs={logs} />);
        await userEvent.click(screen.getByRole('button', { name: /Histórico \(1\)/ }));
        const item = within(screen.getByRole('list', { name: 'Histórico' })).getByRole('listitem');
        expect(item).toHaveTextContent('Alterou: Localização final, Tag de destino, Posição na unidade de destino, Plano de manutenção, Progresso do plano');
        expect(item).not.toHaveTextContent('maintenance_plan');
    });
});
