import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';

const mockError = jest.fn();
jest.mock('sonner', () => ({ toast: { error: (...a: unknown[]) => mockError(...a) } }));

import { BecomeAvailableNotice } from './BecomeAvailableNotice';

const click = () => act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Ficar disponível' })); });

it('explica por que não dá para iniciar e deixa a pessoa disponível', async () => {
    const onBecomeAvailable = jest.fn(async () => {});
    render(<BecomeAvailableNotice onBecomeAvailable={onBecomeAvailable} />);
    expect(screen.getByText(/Você está indisponível/)).toBeInTheDocument();
    await click();
    expect(onBecomeAvailable).toHaveBeenCalledTimes(1);
    expect(mockError).not.toHaveBeenCalled();
});

it('falha ao gravar: avisa e permite tentar de novo', async () => {
    render(<BecomeAvailableNotice onBecomeAvailable={async () => { throw new Error('rede'); }} />);
    await click();
    expect(mockError).toHaveBeenCalledWith('Não foi possível atualizar o status. Tente de novo.');
    expect(screen.getByRole('button', { name: 'Ficar disponível' })).toBeEnabled();
});
