import { fireEvent, render, screen } from '@testing-library/react';
import { AssetReportSwapConfirm } from './AssetReportSwapConfirm';

const base = {
    oldAsset: 'Bomba errada', newAsset: 'Bomba certa', materials: 0, moved: false,
    oldReverted: false, newMoved: false, newKept: false, planRemoved: false, coverRemoved: false,
};
const setup = (over: Partial<typeof base> = {}, isSwapping = false) => {
    const onConfirm = jest.fn();
    const onCancel = jest.fn();
    render(<AssetReportSwapConfirm summary={{ ...base, ...over }} isSwapping={isSwapping} onConfirm={onConfirm} onCancel={onCancel} />);
    return { onConfirm, onCancel };
};

describe('AssetReportSwapConfirm', () => {
    it('troca simples: só o relatório muda de ativo', () => {
        const { onConfirm, onCancel } = setup();
        expect(screen.getByText('Bomba certa')).toBeInTheDocument();
        expect(screen.getByText('Bomba errada')).toBeInTheDocument();
        expect(screen.getAllByRole('listitem')).toHaveLength(2);
        fireEvent.click(screen.getByRole('button', { name: 'Confirmar troca' }));
        fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
        expect(onConfirm).toHaveBeenCalledTimes(1);
        expect(onCancel).toHaveBeenCalledTimes(1);
    });

    it('aprovada com movimentação: lista o que muda nos dois cadastros', () => {
        setup({ materials: 2, moved: true, oldReverted: true, newMoved: true, planRemoved: true, coverRemoved: true });
        expect(screen.getByText(/Recebe 2 materiais/)).toBeInTheDocument();
        expect(screen.getByText(/passa para o destino da movimentação/)).toBeInTheDocument();
        expect(screen.getByText(/plano de manutenção sai do relatório/)).toBeInTheDocument();
        expect(screen.getByText(/volta ao local, situação e prioridade/)).toBeInTheDocument();
        expect(screen.getByText(/sem foto de capa/)).toBeInTheDocument();
    });

    it('ainda não aprovada: a movimentação só acompanha o relatório', () => {
        setup({ moved: true });
        expect(screen.getByText('Recebe a movimentação do relatório.')).toBeInTheDocument();
    });

    it('ativo certo com situação mais nova: avisa que o cadastro dele não muda', () => {
        setup({ moved: true, newKept: true });
        expect(screen.getByText(/O cadastro não muda/)).toBeInTheDocument();
    });

    it('gravando: os botões ficam bloqueados', () => {
        setup({}, true);
        expect(screen.getByRole('button', { name: 'Trocando...' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Cancelar' })).toBeDisabled();
    });
});
