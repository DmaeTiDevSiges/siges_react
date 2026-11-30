import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { AssetReportRejectDialog } from './AssetReportRejectDialog';
import { __resetDialogStack } from '../../../../hooks/useDialogA11y';
import { __resetBackHandlers } from '../../../../utils/backButton';

const reasons = [
    { id: 1, description: 'Fotos do antes', section: 'before' as const },
    { id: 2, description: 'Fotos do depois', section: 'after' as const },
    { id: 99, description: 'Outro', section: null },
];

beforeEach(() => { __resetDialogStack(); __resetBackHandlers(); });

const setup = (over: Partial<React.ComponentProps<typeof AssetReportRejectDialog>> = {}) => {
    const onConfirm = jest.fn();
    const onCancel = jest.fn();
    render(<AssetReportRejectDialog open reasons={reasons} onCancel={onCancel} onConfirm={onConfirm} loading={false} {...over} />);
    return { onConfirm, onCancel };
};
const confirmBtn = () => screen.getByRole('button', { name: 'Confirmar Rejeição' });

describe('AssetReportRejectDialog', () => {
    it('fechado não renderiza nada', () => {
        setup({ open: false });
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('lista os motivos na ordem recebida (sort do banco)', () => {
        setup();
        expect(screen.getByRole('dialog', { name: 'Rejeitar relatório' })).toBeInTheDocument();
        expect(screen.getAllByRole('radio').map(r => (r as HTMLInputElement).value)).toEqual(['1', '2', '99']);
        expect(screen.getByText('Fotos do depois')).toBeInTheDocument();
    });

    it('sem motivo escolhido, confirmar fica desabilitado', () => {
        setup();
        expect(confirmBtn()).toBeDisabled();
    });

    it('motivo 2 sem texto habilita e chama onConfirm(2, "")', () => {
        const { onConfirm } = setup();
        fireEvent.click(screen.getByLabelText('Fotos do depois'));
        expect(confirmBtn()).toBeEnabled();
        fireEvent.click(confirmBtn());
        expect(onConfirm).toHaveBeenCalledWith(2, '');
    });

    it('motivo 99 sem texto (ou só espaços) continua desabilitado; com texto habilita', () => {
        const { onConfirm } = setup();
        fireEvent.click(screen.getByLabelText('Outro'));
        expect(confirmBtn()).toBeDisabled();
        fireEvent.change(screen.getByLabelText('Observação'), { target: { value: '   ' } });
        expect(confirmBtn()).toBeDisabled();
        fireEvent.change(screen.getByLabelText('Observação'), { target: { value: ' piso sujo ' } });
        expect(confirmBtn()).toBeEnabled();
        fireEvent.click(confirmBtn());
        expect(onConfirm).toHaveBeenCalledWith(99, 'piso sujo');
    });

    it('carregando: confirmar desabilitado e mostra Processando', () => {
        setup({ loading: true });
        fireEvent.click(screen.getByLabelText('Fotos do depois'));
        expect(screen.getByRole('button', { name: 'Processando...' })).toBeDisabled();
    });

    it('Cancelar chama onCancel', () => {
        const { onCancel } = setup();
        fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
        expect(onCancel).toHaveBeenCalled();
    });

    it('carregando motivos: mostra o texto e mantém confirmar desabilitado', () => {
        setup({ reasons: [], reasonsLoading: true });
        expect(screen.getByText('Carregando motivos...')).toBeInTheDocument();
        expect(confirmBtn()).toBeDisabled();
    });

    it('lista vazia/erro: explica, oferece Tentar novamente e mantém confirmar desabilitado', () => {
        const onRetry = jest.fn();
        setup({ reasons: [], onRetry });
        expect(screen.getByText('Não foi possível carregar os motivos. Verifique a conexão e tente novamente.')).toBeInTheDocument();
        expect(confirmBtn()).toBeDisabled();
        fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
        expect(onRetry).toHaveBeenCalledTimes(1);
    });
});
