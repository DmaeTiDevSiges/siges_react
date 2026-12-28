import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

let mockConflicts: Record<string, string> = {};
jest.mock('../../../hooks/useTeamConflicts', () => ({ useTeamConflicts: () => (id: string) => mockConflicts[id] }));
jest.mock('../../reports/VisitReportPDFButton', () => ({ VisitReportPDFButton: () => <button>pdf</button> }));
jest.mock('../../ordersVisits/VisitCostsDetails', () => ({
    VisitCostsDetails: ({ kind, onItemClick }: { kind: string; onItemClick?: (ovaId?: string) => void }) => <button onClick={() => onItemClick?.('44')}>item {kind}</button>,
}));
jest.mock('../../ordersVisits/FinancialDecisionMenu', () => ({ FinancialDecisionMenu: () => <button>Decidir</button> }));
jest.mock('../../ordersVisits/RevertFinancialApprovalButton', () => ({ RevertFinancialApprovalButton: () => <button>Estornar</button> }));
jest.mock('../../ordersVisits/SubmitCostsButton', () => ({ SubmitCostsButton: () => <button>Enviar</button> }));

import { VisitsList, VisitsListRow, type VisitsListRowProps } from './VisitsList';

const visit = {
    id: '1', ovMask: '2371.1.2026.01', typeCode: 'ELE', typeSubCode: 'COR', priorityCode: 'MD', unitDescription: 'EBAP 09B', requestedServices: 'Retirar inversor',
    providerCompanyName: 'Empresa X', teamCode: 'ELETP 06', ovStatusId: 2, ovProcessingId: 5, processingDescription: 'APROVADA', ovOStatusId: 6, ovOStatusDescription: 'SUSPENSA',
    ovOSuspendedReasonDescription: 'PROX.TURNO', ovStartedAt: '2026-12-03T08:50:00', ovEndedAt: '2026-12-03T12:21:00', ovDurationHours: 3.5,
    servicesValue: 560, materialsValue: 0, vehiclesValue: 80, totalValue: 640,
};
const member = (id: number) => ({ id: String(id), ovId: '1', userId: String(id), userName: `Pessoa ${id}` });
const setup = (over: object = {}, props: Partial<VisitsListRowProps> = {}) => {
    const onOpen = jest.fn();
    render(<VisitsList><VisitsListRow visit={{ ...visit, ...over } as any} onOpen={onOpen} {...props} /></VisitsList>);
    return onOpen;
};
const total = () => screen.getByRole('button', { name: /^Custos da visita/ });
beforeEach(() => { mockConflicts = {}; });

it('mostra empresa, situações, equipe e período', () => {
    setup({}, { teamMembers: [member(1)] as any });
    expect(screen.getByRole('img', { name: 'Empresa responsável: Empresa X' })).toBeInTheDocument();
    for (const text of ['Aprovada', 'OS: Suspensa · Prox.turno', 'ELETP 06', '03/12/2026', '08:50 às 12:21', '3,5 h']) expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Pessoa 1' })).toBeInTheDocument();
});

it('sem empresa, sem equipe e não iniciada', () => {
    setup({ providerCompanyName: undefined, ovStartedAt: null, ovEndedAt: null, ovDurationHours: 0 });
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.getByText('Não iniciada')).toBeInTheDocument();
});

it('equipe grande: quem está em conflito nunca fica escondido no "+N"', () => {
    mockConflicts = { 5: '99.1' };
    setup({}, { teamMembers: [1, 2, 3, 4, 5].map(member) as any });
    expect(screen.getByRole('img', { name: 'Pessoa 5 · Conflito: também está na visita em aberto 99.1' })).toBeInTheDocument();
    expect(screen.getByText('+2')).toHaveAttribute('title', 'Pessoa 3, Pessoa 4');
});

it('linha e número abrem a visita uma vez; PDF não abre', () => {
    const onOpen = setup();
    fireEvent.click(screen.getByText('pdf'));
    expect(onOpen).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '2371.1.2026.01' }));
    expect(onOpen).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText('Retirar inversor'));
    expect(onOpen).toHaveBeenCalledTimes(2);
});

it('total abre só os custos com valor e avisa a tela; itens levam à aba', () => {
    const onOpenVisitTab = jest.fn();
    const onOpenDetailsChange = jest.fn();
    const onOpen = setup({}, { onOpenVisitTab, onOpenDetailsChange });
    fireEvent.click(total());
    expect(onOpenDetailsChange).toHaveBeenLastCalledWith('services');
    expect(screen.queryByText('item materials')).toBeNull();
    fireEvent.click(screen.getByText('item vehicles'));
    expect(onOpenVisitTab).toHaveBeenCalledWith('transport');
    fireEvent.click(total());
    expect(onOpenDetailsChange).toHaveBeenLastCalledWith(null);
    expect(screen.queryByText('item services')).toBeNull();
    expect(onOpen).not.toHaveBeenCalled();
});

it('sem custos o total não é botão; rejeitada mostra o motivo mesmo zerada', () => {
    const zero = { servicesValue: 0, vehiclesValue: 0, totalValue: 0 };
    setup(zero);
    expect(screen.queryByRole('button', { name: /^Custos da visita/ })).toBeNull();
    setup({ ...zero, ovCostsStatus: 'rejected', ovCostsRejectionReason: 'Km errado' });
    fireEvent.click(total());
    expect(screen.getByText('Motivo da rejeição: Km errado')).toBeInTheDocument();
});

it.each([
    ['pending', 'Enviar'], ['waiting', 'Decidir'], ['approved', 'Estornar'],
])('custos %s: ação %s só com permissão e fora do arquivo', (ovCostsStatus, name) => {
    const allowed = { canSubmitCosts: true, canDecideFinancial: true, canRevertFinancial: true, currentUserId: '3' };
    setup({ ovCostsStatus });
    setup({ ovCostsStatus, isFiled: true }, allowed);
    expect(screen.queryByRole('button', { name })).toBeNull();
    setup({ ovCostsStatus }, allowed);
    expect(screen.getByRole('button', { name })).toBeInTheDocument();
});

it('avaliação e chat: só quando existem, com o texto completo no nome', () => {
    setup();
    expect(screen.queryByRole('img', { name: /^(Avaliação|Chat)/ })).toBeNull();
    setup({ chatStatus: 'closed' }, { evaluation: { total: 5, failed: 1, points: 2 }, chat: { messages: 3 } });
    expect(screen.getByRole('img', { name: 'Avaliação: 4 de 5 cumpridos' })).toHaveTextContent('4/5');
    expect(screen.getByRole('img', { name: 'Chat: 3 mensagens · encerrado' })).toBeInTheDocument();
});
