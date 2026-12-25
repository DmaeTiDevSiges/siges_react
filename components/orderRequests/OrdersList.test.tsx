import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';

jest.mock('../../contexts/UiVersionContext', () => ({ useUiVersion: () => ({ isV2: true }) }));
jest.mock('./OrderActionManager', () => ({ OrderActionManager: () => <button type="button">Mais ações</button> }));

import { OrdersList } from './OrdersList';

const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
const make = (id: number, extra = {}) => ({
    id: String(id), orderMask: `${id}.1.2026`, typeCode: 'MEC', typeSubCode: 'COR', priorityCode: 'AT', unitDescription: `Unidade ${id}`,
    requestedServices: 'Trocar bomba', requestedAt: ago(40), statusId: 5, statusDescription: 'EXECUÇÃO', ...extra,
}) as any;
const rows = () => within(screen.getByRole('list')).getAllByRole('listitem');

it('OS suspensa: situação com dias e motivo, idade e prioridade; ação não abre a OS', () => {
    const onSelect = jest.fn();
    const order = make(1, { statusId: 6, statusDescription: 'SUSPENSA', statusAt: ago(12), suspendedReasonDescription: 'AGUARDANDO MATERIAL' });
    render(<OrdersList label="OS's" kind="OS" orders={[order]} onSelect={onSelect} />);
    expect(rows()[0]).toHaveTextContent('Alta');
    expect(screen.getByText('Suspensa há 12 dias · Aguardando material')).toBeInTheDocument();
    expect(screen.getByText('Aberta há 40 dias')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Mais ações' }));
    expect(onSelect).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '1.1.2026' }));
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(order);
});

it('SS: seguir e Gerar OS não abrem a SS; a linha abre', () => {
    const calls = { select: jest.fn(), follow: jest.fn(), generate: jest.fn() };
    const order = make(2, { statusId: 1, statusDescription: 'NAO PROGRAMADA' });
    render(<OrdersList label="SS's" kind="SS" orders={[order]} onSelect={calls.select} onToggleFollow={calls.follow} onGenerateOS={calls.generate} />);
    expect(screen.queryByText(/n[aã]o programada/i)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Seguir' }));
    fireEvent.click(screen.getByRole('button', { name: 'Gerar OS' }));
    expect(calls.follow).toHaveBeenCalledWith('2');
    expect(calls.generate).toHaveBeenCalledWith(order);
    expect(calls.select).not.toHaveBeenCalled();
    fireEvent.click(rows()[0]);
    expect(calls.select).toHaveBeenCalledTimes(1);
});

it('OS concluída mostra a data de conclusão no lugar da idade', () => {
    render(<OrdersList label="Concluídas" kind="closedOS" orders={[make(3, { statusId: 8, statusDescription: 'CONCLUIDA', statusAt: '2026-11-03T09:28:00' })]} />);
    expect(screen.getByText('03/11/2026 09:28 h')).toBeInTheDocument();
    expect(screen.queryByText(/Aberta há/)).toBeNull();
});

it('mostra 15 linhas e o restante a pedido', () => {
    render(<OrdersList label="OS's" kind="OS" orders={Array.from({ length: 20 }, (_, i) => make(i))} />);
    expect(rows()).toHaveLength(15);
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar todas (20)' }));
    expect(rows()).toHaveLength(20);
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar menos' }));
    expect(rows()).toHaveLength(15);
});
