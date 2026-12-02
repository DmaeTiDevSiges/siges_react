import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { UiVersionProvider } from '../../contexts/UiVersionContext';
import { getBrazilDateInputValue } from '../../utils/formatters';
import { BatchFileVisitsModal } from './BatchFileVisitsModal';

const visits = [
    { id: '1', mask: 'OS-1.01', unitDescription: 'EBAP 13', totalValue: 100 },
    { id: '2', mask: 'OS-2.01', unitDescription: 'EBAP 03', totalValue: 250.5 },
];

const renderModal = (props: Partial<React.ComponentProps<typeof BatchFileVisitsModal>> = {}) => {
    const onClose = jest.fn();
    const onConfirm = jest.fn().mockResolvedValue(undefined);
    render(
        <UiVersionProvider>
            <BatchFileVisitsModal isOpen visits={visits} ineligibleCount={0} onClose={onClose} onConfirm={onConfirm} {...props} />
        </UiVersionProvider>,
    );
    return { onClose, onConfirm };
};

const submit = () => screen.getByRole('button', { name: /Arquivar \d+ visita/ });
const dateField = () => screen.getByLabelText('Data do pagamento') as HTMLInputElement;
const docField = () => screen.getByLabelText(/Documento/) as HTMLInputElement;

describe('BatchFileVisitsModal', () => {
    it('abre com a data de hoje, todas marcadas e o total somado', () => {
        renderModal();
        expect(dateField().value).toBe(getBrazilDateInputValue());
        expect(screen.getByText(/Total R\$\s*350,50/)).toBeTruthy();
        expect(submit()).toHaveProperty('disabled', false);
    });

    it('envia ids marcados, data e documento', () => {
        const { onConfirm } = renderModal();
        fireEvent.change(dateField(), { target: { value: '2026-12-01' } });
        fireEvent.change(docField(), { target: { value: 'PROC-9' } });
        fireEvent.click(submit());
        expect(onConfirm).toHaveBeenCalledWith({ visitIds: ['1', '2'], paymentAt: '2026-12-01', paymentDoc: 'PROC-9' });
    });

    it('desmarcar uma visita atualiza o total e os ids enviados', () => {
        const { onConfirm } = renderModal();
        fireEvent.click(screen.getByLabelText('OS-1.01'));
        expect(screen.getByText(/Total R\$\s*250,50/)).toBeTruthy();
        fireEvent.click(submit());
        expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ visitIds: ['2'] }));
    });

    it('bloqueia data vazia ou futura', () => {
        renderModal();
        fireEvent.change(dateField(), { target: { value: '' } });
        expect(submit()).toHaveProperty('disabled', true);
        fireEvent.change(dateField(), { target: { value: '2999-01-01' } });
        expect(submit()).toHaveProperty('disabled', true);
    });

    it('bloqueia documento com mais de 100 caracteres', () => {
        renderModal();
        fireEvent.change(docField(), { target: { value: 'x'.repeat(101) } });
        expect(submit()).toHaveProperty('disabled', true);
    });

    it('bloqueia quando nenhuma visita está marcada', () => {
        renderModal();
        fireEvent.click(screen.getByLabelText('OS-1.01'));
        fireEvent.click(screen.getByLabelText('OS-2.01'));
        expect(submit()).toHaveProperty('disabled', true);
    });

    it('avisa quantas visitas não elegíveis ficaram de fora', () => {
        renderModal({ ineligibleCount: 3 });
        expect(screen.getByText(/3 visita\(s\) não elegível/)).toBeTruthy();
    });

    it('fecha pelo X no canto e não tem botão Voltar', () => {
        const { onClose } = renderModal();
        expect(screen.queryByText('Voltar')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('não aparece fechado', () => {
        renderModal({ isOpen: false });
        expect(screen.queryByLabelText('Data do pagamento')).toBeNull();
    });
});
