import React from 'react';
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

jest.mock('../../../../services/dataService', () => ({
    dataService: { getTypeAttributeConfigs: jest.fn(), copyTypeAttributes: jest.fn() },
}));
jest.mock('../../../../services/core/supabase', () => ({ supabase: {} }));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

import { toast } from 'sonner';
import { dataService } from '../../../../services/dataService';
import { CopyAttributesModal } from './CopyAttributesModal';

const getConfigs = dataService.getTypeAttributeConfigs as jest.Mock;
const copy = dataService.copyTypeAttributes as jest.Mock;

const types = [
    { id: '2', code: 'BS', description: 'BOMBA SUBMERSA' },
    { id: '1', code: 'BC', description: 'BOMBA CENTRIFUGA' },
    { id: '3', code: 'CAP', description: 'CAPACITOR' },
] as any[];
const config = (attributeId: string, label: string) =>
    ({ id: `j${attributeId}`, attributeId, label, orderIndex: 1, isRequired: false, colSpan: 12 }) as any;
const targetConfigs = [config('10', 'Potência')];

const setup = () => {
    const onClose = jest.fn();
    const onCopied = jest.fn();
    render(
        <QueryClientProvider client={new QueryClient()}>
            <CopyAttributesModal isOpen onClose={onClose} onCopied={onCopied}
                targetType={types[0]} types={types} targetConfigs={targetConfigs} />
        </QueryClientProvider>,
    );
    return { onClose, onCopied };
};
const copyButton = () => screen.getByRole('button', { name: /^Copiar$/ });
const choose = (name: string) => fireEvent.click(screen.getByRole('button', { name: new RegExp(name) }));

describe('CopyAttributesModal', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        getConfigs.mockResolvedValue([config('10', 'Potência'), config('20', 'Tensão')]);
        copy.mockResolvedValue(1);
    });

    it('lista os outros tipos, sem o destino, e busca por código e descrição', () => {
        setup();
        expect(screen.queryByRole('button', { name: /BOMBA SUBMERSA/ })).not.toBeInTheDocument();
        const search = screen.getByPlaceholderText('Buscar tipo...');
        fireEvent.change(search, { target: { value: 'cap' } });
        expect(screen.getByText('CAPACITOR')).toBeInTheDocument();
        expect(screen.queryByText('BOMBA CENTRIFUGA')).not.toBeInTheDocument();
        fireEvent.change(search, { target: { value: 'centri' } });
        expect(screen.getByText('BOMBA CENTRIFUGA')).toBeInTheDocument();
        expect(screen.queryByText('CAPACITOR')).not.toBeInTheDocument();
    });

    it('"Copiar" começa desabilitado', () => {
        setup();
        expect(copyButton()).toBeDisabled();
    });

    it('mostra a prévia da origem escolhida', async () => {
        setup();
        choose('BOMBA CENTRIFUGA');
        expect(await screen.findByText('1 a acrescentar · 1 já existem')).toBeInTheDocument();
        expect(screen.getByText('Tensão')).toBeInTheDocument();
        expect(copyButton()).toBeEnabled();
    });

    it('sem nada novo mantém "Copiar" desabilitado', async () => {
        getConfigs.mockResolvedValue([config('10', 'Potência')]);
        setup();
        choose('BOMBA CENTRIFUGA');
        expect(await screen.findByText('0 a acrescentar · 1 já existem')).toBeInTheDocument();
        expect(copyButton()).toBeDisabled();
    });

    it('atributo excluído no catálogo não entra na prévia nem conta como existente', async () => {
        getConfigs.mockResolvedValue([config('10', 'Potência'), config('20', 'Tensão'), { ...config('40', 'Antigo'), isDeleted: true }]);
        setup();
        choose('BOMBA CENTRIFUGA');
        expect(await screen.findByText('1 a acrescentar · 1 já existem')).toBeInTheDocument();
        expect(screen.queryByText('Antigo')).not.toBeInTheDocument();
    });

    it('copia, avisa a tela e fecha', async () => {
        const { onClose, onCopied } = setup();
        choose('BOMBA CENTRIFUGA');
        await screen.findByText('Tensão');
        fireEvent.click(copyButton());
        await waitFor(() => expect(onClose).toHaveBeenCalled());
        expect(copy).toHaveBeenCalledWith('1', '2');
        expect(onCopied).toHaveBeenCalled();
        expect(toast.success).toHaveBeenCalledWith('1 atributo(s) copiado(s)');
    });

    it('erro ao copiar mantém o modal aberto', async () => {
        copy.mockRejectedValue(new Error('x'));
        const { onClose } = setup();
        choose('BOMBA CENTRIFUGA');
        await screen.findByText('Tensão');
        fireEvent.click(copyButton());
        await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Erro ao copiar atributos'));
        expect(onClose).not.toHaveBeenCalled();
    });

    it('erro ao ler a origem avisa e mantém "Copiar" desabilitado', async () => {
        getConfigs.mockRejectedValue(new Error('x'));
        setup();
        choose('BOMBA CENTRIFUGA');
        await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Erro ao carregar atributos da origem'));
        expect(copyButton()).toBeDisabled();
    });

    it('clique duplo grava uma única vez', async () => {
        copy.mockReturnValue(new Promise(() => {}));
        setup();
        choose('BOMBA CENTRIFUGA');
        await screen.findByText('Tensão');
        const button = copyButton();
        act(() => { button.click(); button.click(); });
        expect(copy).toHaveBeenCalledTimes(1);
    });

    it('resposta atrasada de outra origem não aparece na prévia', async () => {
        let resolveFirst: (value: unknown) => void = () => {};
        getConfigs.mockImplementation((id: string) => id === '1'
            ? new Promise(resolve => { resolveFirst = resolve; })
            : Promise.resolve([config('30', 'Capacitância')]));
        setup();
        choose('BOMBA CENTRIFUGA');
        choose('CAPACITOR');
        await screen.findByText('Capacitância');
        await act(async () => { resolveFirst([config('20', 'Tensão')]); });
        expect(screen.getByText('Capacitância')).toBeInTheDocument();
        expect(screen.queryByText('Tensão')).not.toBeInTheDocument();
    });
});
