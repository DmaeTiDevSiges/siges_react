import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

let mockV2 = true;
jest.mock('../../contexts/UiVersionContext', () => ({ useUiVersion: () => ({ isV2: mockV2 }) }));
jest.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: null }) }));
jest.mock('../../services/dataService', () => ({ dataService: { getPublicImageUrl: () => 'foto.jpg' } }));
jest.mock('../../contexts/PermissionsContext', () => ({ usePermissions: () => ({ canCreate: () => false, canView: () => false, canEdit: () => false, canDelete: () => false }) }));
jest.mock('../../services/media/screenshotService', () => ({ captureCardImage: jest.fn().mockResolvedValue('imagem') }));
jest.mock('../../utils/imageClipboard', () => ({ copyImageWithFallback: jest.fn().mockResolvedValue('copied') }));
jest.mock('../orderRequests/modals/CancelOrderModal', () => ({ CancelOrderModal: () => null }));
jest.mock('../ui/Marker', () => ({ Marker: () => null }));
jest.mock('../orderRequests/OrderActionManager', () => ({ OrderActionManager: () => null }));

import { OrderRequestCardListItem } from '../orderRequests/OrderRequestCardListItem';
import { ServiceRequestCardListItem } from '../serviceRequests/ServiceRequestCardListItem';
import { OrderCardDetail } from '../orderRequests/OrderRequestCardDetail';
import { ServiceRequestCardDetail } from '../serviceRequests/ServiceRequestCardDetail';
import { captureCardImage } from '../../services/media/screenshotService';

const order = {
    id: '7', orderMask: '2546.0.2026', typeCode: 'MEC', typeSubCode: 'COR', objectCode: 'SRV', priorityCode: 'MD',
    statusId: 5, statusDescription: 'EXECUÇÃO', statusAt: '2026-11-03T09:28:00', requestedServices: 'Trocar bomba',
} as any;
const topSituations = () => screen.queryByRole('list', { name: 'Situação' });

beforeEach(() => { mockV2 = true; });

it('OS: número, tipo, prioridade e situação no topo; data da situação no rodapé', () => {
    render(<OrderRequestCardListItem order={order} />);
    expect(screen.getByText('2546.0.2026')).toBeInTheDocument();
    expect(screen.getByText('MEC/COR/SRV')).toBeInTheDocument();
    expect(screen.getByText('Prioridade Média')).toBeInTheDocument();
    expect(topSituations()).toHaveTextContent('Execução');
    expect(screen.queryByText('EXECUÇÃO')).toBeNull();
    expect(screen.getByText('03/11/2026 09:28 h')).toBeInTheDocument();
});

it('SS não programada: idade no lugar da situação; seguir e Gerar OS não abrem o cartão', () => {
    const onClick = jest.fn();
    const onToggleFollow = jest.fn();
    const onGenerateOS = jest.fn();
    const requestedAt = new Date(Date.now() - 40 * 86_400_000).toISOString();
    render(<ServiceRequestCardListItem order={{ ...order, statusId: 1, statusDescription: 'NAO PROGRAMADA', requestedAt }} onClick={onClick} onToggleFollow={onToggleFollow} onGenerateOS={onGenerateOS} />);
    expect(screen.getByText('SS MEC')).toBeInTheDocument();
    expect(topSituations()).toBeNull();
    expect(screen.queryByText('NAO PROGRAMADA')).toBeNull();
    expect(screen.getByText('40 dias')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Gerar OS' }));
    expect(onGenerateOS).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Seguir' }));
    expect(onToggleFollow).toHaveBeenCalledTimes(1);
    expect(onClick).not.toHaveBeenCalled();
});

it.each([['novo', true], ['atual', false]])('SS (estilo %s): data do pedido junto do solicitante e data da situação no rodapé', (_name, v2) => {
    mockV2 = v2;
    render(<ServiceRequestCardListItem order={{ ...order, requestedAt: '2026-11-01T08:00:00' }} />);
    expect(screen.getAllByText('01/11/2026 08:00 h')).toHaveLength(1);
    expect(screen.getAllByText('03/11/2026 09:28 h')).toHaveLength(1);
});

it.each([
    ['detalhe da OS', OrderCardDetail],
    ['detalhe da SS', ServiceRequestCardDetail],
])('%s: motivo ao lado da situação, só quando suspensa', (_name, Component) => {
    const suspended = { ...order, statusId: 6, statusDescription: 'SUSPENSA', suspendedReasonDescription: 'AGUARDANDO MATERIAL' };
    const { rerender } = render(<Component order={suspended} />);
    expect(screen.getByText('SUSPENSA')).toHaveTextContent('SUSPENSA · Aguardando material');
    rerender(<Component order={{ ...suspended, statusId: 5, statusDescription: 'EXECUÇÃO' }} />);
    expect(screen.queryByText(/Aguardando material/)).toBeNull();
});

it.each([['OS', OrderRequestCardListItem], ['SS', ServiceRequestCardListItem]])('%s suspensa: há quantos dias parou, motivo e idade no topo; concluída não mostra idade', (_name, Item) => {
    const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
    const suspended = { ...order, statusId: 6, statusDescription: 'SUSPENSA', statusAt: ago(12), requestedAt: ago(20), suspendedReasonDescription: 'AGUARDANDO MATERIAL' };
    const { rerender } = render(<Item order={suspended} />);
    expect(topSituations()).toHaveTextContent('Suspensa 12 dias · Aguardando material');
    expect(screen.getByText('20 dias')).toBeInTheDocument();
    rerender(<Item order={{ ...suspended, statusId: 8, statusDescription: 'CONCLUIDA' }} />);
    expect(topSituations()).toHaveTextContent('Concluída');
    expect(screen.queryByText(/Aberta|Aguardando/)).toBeNull();
});

it('SS sem a opção de seguir: sem estrela', () => {
    render(<ServiceRequestCardListItem order={order} />);
    expect(screen.queryByRole('button', { name: 'Seguir' })).toBeNull();
});

it.each([
    ['OS', OrderCardDetail, 'MEC/COR/SRV', 'order-7'],
    ['SS', ServiceRequestCardDetail, 'SS MEC', 'service-request-detail-7'],
])('detalhe da %s: mesmo topo, situação no rodapé, e copiar imagem não abre o cartão', async (subject, Detail, types, cardId) => {
    const onClick = jest.fn();
    render(<Detail order={order} onClick={onClick} />);
    expect(screen.getByText(types)).toBeInTheDocument();
    expect(screen.getByText('Prioridade Média')).toBeInTheDocument();
    expect(topSituations()).toBeNull();
    expect(screen.getByText('EXECUÇÃO')).toBeInTheDocument();
    const copy = screen.getByRole('button', { name: `Copiar imagem da ${subject}` });
    fireEvent.click(copy);
    await waitFor(() => expect(copy).toBeEnabled());
    expect(captureCardImage).toHaveBeenLastCalledWith(cardId);
    expect(onClick).not.toHaveBeenCalled();
});

it('estilo Atual: OS e SS continuam com o topo antigo', () => {
    mockV2 = false;
    render(<><OrderRequestCardListItem order={order} /><ServiceRequestCardListItem order={order} /><OrderCardDetail order={order} /><ServiceRequestCardDetail order={order} /></>);
    expect(screen.getAllByText('EXECUÇÃO')).toHaveLength(4);
    expect(screen.queryByText('Prioridade Média')).toBeNull();
});

it.each([['OS', OrderRequestCardListItem], ['SS', ServiceRequestCardListItem]])('%s: solicitante, equipe, telefone e data do pedido', (_name, Item) => {
    render(<Item order={{ ...order, requesterName: 'Ana Souza', requesterNameShort: 'Ana', requesterTeamCode: 'EQ-01', requesterPhone: '(51) 90000-0000', requestedAt: '2026-11-01T08:00:00' }} />);
    ['Ana Souza', 'EQ-01', '(51) 90000-0000', '01/11/2026 08:00 h'].forEach(text => expect(screen.getByText(text)).toBeInTheDocument());
});

it.each([['OS', OrderRequestCardListItem], ['SS', ServiceRequestCardListItem]])('%s: miniatura só com foto, conta as demais e não abre o cartão', (_name, Item) => {
    const onClick = jest.fn();
    const { rerender } = render(<Item order={order} onClick={onClick} />);
    expect(screen.queryByRole('button', { name: /^Ver .*foto/ })).toBeNull();
    rerender(<Item order={{ ...order, imgFilePath: 'pasta', imgFilesNames: ['a.jpg', 'b.jpg', 'c.jpg'] }} onClick={onClick} />);
    expect(screen.getByText('+2')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ver 3 fotos' }));
    expect(onClick).not.toHaveBeenCalled();
});

it('OS: situação e a data em que começou ficam na mesma etiqueta', () => {
    render(<OrderRequestCardListItem order={{ ...order, statusId: 6, statusDescription: 'SUSPENSA', suspendedReasonDescription: 'PROX.TURNO' }} />);
    expect(topSituations()).toHaveTextContent(/Suspensa .* · Prox\.turno/);
    expect(topSituations()).toHaveTextContent('03/11/2026 09:28 h');
});

it('SS: logos das empresas das OS agrupados, com "+N" acima de três', () => {
    const orderCompanies = ['Alfa', 'Beta', 'Gama', 'Delta', 'Zeta'].map((name, i) => ({ id: String(i), name }));
    const { rerender } = render(<ServiceRequestCardListItem order={{ ...order, orderCompanies }} />);
    expect(screen.getByRole('img', { name: "Empresas das OS's: Alfa, Beta, Gama, Delta, Zeta" })).toHaveTextContent('+3');
    rerender(<ServiceRequestCardListItem order={order} />);
    expect(screen.queryByRole('img', { name: /^Empresas das OS/ })).toBeNull();
});
