import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

jest.mock('../../contexts/UiVersionContext', () => ({ useUiVersion: () => ({ isV2: true }) }));
jest.mock('./OrderActionManager', () => ({ OrderActionManager: () => <button type="button">Mais ações</button> }));

const mockUpdate = jest.fn().mockResolvedValue(undefined);
jest.mock('../../services/dataService', () => ({ dataService: { updateServiceRequestStatus: (...a: unknown[]) => mockUpdate(...a) } }));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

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
    render(<OrdersList label="OS's" record="OS" phase="open" orders={[order]} onSelect={onSelect} />);
    expect(rows()[0]).toHaveTextContent('Alta');
    expect(screen.getByText('Suspensa 12 dias · Aguardando material')).toBeInTheDocument();
    expect(screen.getByText('40 dias').parentElement).toHaveTextContent('Aberta 40 dias');
    fireEvent.click(screen.getByRole('button', { name: 'Mais ações' }));
    expect(onSelect).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '1.1.2026' }));
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(order);
});

it('SS: seguir e Gerar OS não abrem a SS; a linha abre', () => {
    const calls = { select: jest.fn(), follow: jest.fn(), generate: jest.fn() };
    const order = make(2, { statusId: 1, statusDescription: 'NAO PROGRAMADA' });
    render(<OrdersList label="SS's" record="SS" phase="unscheduled" orders={[order]} onSelect={calls.select} onToggleFollow={calls.follow} onGenerateOS={calls.generate} />);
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
    render(<OrdersList label="Concluídas" record="OS" phase="done" orders={[make(3, { statusId: 8, statusDescription: 'CONCLUIDA', statusAt: '2026-11-03T09:28:00' })]} />);
    expect(screen.getByText('03/11/2026 09:28 h')).toBeInTheDocument();
    expect(screen.queryByText(/Aberta há/)).toBeNull();
});

it('mostra 15 linhas e o restante a pedido', () => {
    render(<OrdersList label="OS's" record="OS" phase="open" orders={Array.from({ length: 20 }, (_, i) => make(i))} />);
    expect(rows()).toHaveLength(15);
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar todas (20)' }));
    expect(rows()).toHaveLength(20);
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar menos' }));
    expect(rows()).toHaveLength(15);
});

it('SS aberta: situação e idade; recalcular só para super admin e sem abrir a SS', async () => {
    const onSelect = jest.fn();
    const onSynced = jest.fn();
    const list = (isAdminSuper: boolean) => <OrdersList label="SS's" record="SS" phase="open" orders={[make(4)]} currentUser={{ id: '1', isAdminSuper } as any} onSelect={onSelect} onStatusSynced={onSynced} />;
    const { rerender } = render(list(false));
    expect(rows()[0]).toHaveTextContent('Execução');
    expect(screen.getByText('40 dias').parentElement).toHaveTextContent('Aberta 40 dias');
    expect(screen.queryByRole('button', { name: /Recalcular|Gerar OS|Mais ações/ })).toBeNull();
    rerender(list(true));
    fireEvent.click(screen.getByRole('button', { name: /Recalcular/ }));
    await waitFor(() => expect(onSynced).toHaveBeenCalled());
    expect(mockUpdate).toHaveBeenCalledWith('4');
    expect(onSelect).not.toHaveBeenCalled();
});

it('SS cancelada: motivo e data do cancelamento', () => {
    render(<OrdersList label="Canceladas" record="SS" phase="canceled" orders={[make(5, { statusId: 7, statusDescription: 'CANCELADA', statusAt: '2026-11-03T09:28:00', cancelReasonDescription: 'DUPLICADA' })]} />);
    expect(screen.getByText('Cancelada · Duplicada')).toBeInTheDocument();
    expect(screen.getByText('03/11/2026 09:28 h')).toBeInTheDocument();
});

it('OS mostra a empresa responsável (logo ou iniciais); SS e OS sem empresa não', () => {
    const company = { providerCompanyName: 'Alfa Engenharia', providerLogo: 'https://exemplo/logo.png' };
    const { rerender } = render(<OrdersList label="OS's" record="OS" phase="open" orders={[make(6, company), make(7, { ...company, providerLogo: undefined }), make(8)]} />);
    expect(within(rows()[0]).getByRole('img', { name: 'Empresa responsável: Alfa Engenharia' }).querySelector('img')).not.toBeNull();
    expect(within(rows()[1]).getByRole('img', { name: 'Empresa responsável: Alfa Engenharia' })).toHaveTextContent('AE');
    expect(within(rows()[2]).queryByRole('img', { name: /Empresa/ })).toBeNull();
    rerender(<OrdersList label="SS's" record="SS" phase="open" orders={[make(6, company)]} />);
    expect(screen.queryByRole('img', { name: /Empresa/ })).toBeNull();
});

it('período: todas as linhas carregadas, data do pedido e motivo só da cancelada', () => {
    const orders = Array.from({ length: 20 }, (_, i) => make(i, { requestedAt: '2026-12-01T08:16:00', cancelReasonDescription: 'DUPLICADA', ...(i === 0 && { statusId: 7, statusDescription: 'CANCELADA' }) }));
    render(<OrdersList label="OS's do período" record="OS" phase="period" orders={orders} />);
    expect(rows()).toHaveLength(20);
    expect(screen.queryByRole('button', { name: /Mostrar todas/ })).toBeNull();
    expect(rows()[0]).toHaveTextContent('Cancelada · Duplicada');
    expect(rows()[1]).not.toHaveTextContent('Duplicada');
    expect(rows()[1]).toHaveTextContent('01/12/2026 08:16 h');
    expect(screen.queryByText(/Aberta há/)).toBeNull();
});
