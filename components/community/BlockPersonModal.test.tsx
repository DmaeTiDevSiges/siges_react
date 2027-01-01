import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockData: Record<string, jest.Mock> = { setCommunityBlock: jest.fn() };
const mockToast = { success: jest.fn(), error: jest.fn() };
jest.mock('../../services/dataService', () => ({
    dataService: new Proxy({}, { get: (_t, name: string) => (...a: unknown[]) => mockData[name](...a) }),
}));
jest.mock('sonner', () => ({ toast: { success: (...a: unknown[]) => mockToast.success(...a), error: (...a: unknown[]) => mockToast.error(...a) } }));

import { BlockPersonModal } from './BlockPersonModal';
import { person } from '../../tests/communityFixtures';

const open = () => {
    const client = new QueryClient();
    const props = { onClose: jest.fn(), onBlocked: jest.fn(), invalidate: jest.spyOn(client, 'invalidateQueries') };
    render(
        <QueryClientProvider client={client}>
            <BlockPersonModal person={person('2', 'Ana')} isOpen onClose={props.onClose} onBlocked={props.onBlocked} />
        </QueryClientProvider>,
    );
    return props;
};

beforeEach(() => { jest.clearAllMocks(); mockData.setCommunityBlock.mockReset().mockResolvedValue(undefined); });

it('só bloqueia depois de confirmar, e atualiza toda a Comunidade', async () => {
    const { onClose, onBlocked, invalidate } = open();
    expect(mockData.setCommunityBlock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Bloquear' }));
    await waitFor(() => expect(onBlocked).toHaveBeenCalledTimes(1));
    expect(mockData.setCommunityBlock).toHaveBeenCalledWith('2', true);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['community'] });
    expect(onClose).toHaveBeenCalled();
});

it('cancelar não bloqueia', () => {
    const { onClose } = open();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(onClose).toHaveBeenCalled();
    expect(mockData.setCommunityBlock).not.toHaveBeenCalled();
});

it('erro mantém a janela e avisa', async () => {
    mockData.setCommunityBlock.mockRejectedValue(new Error('Sem conexão.'));
    const { onClose, onBlocked } = open();
    fireEvent.click(screen.getByRole('button', { name: 'Bloquear' }));
    await waitFor(() => expect(mockToast.error).toHaveBeenCalledWith('Sem conexão.'));
    expect(onClose).not.toHaveBeenCalled();
    expect(onBlocked).not.toHaveBeenCalled();
});
