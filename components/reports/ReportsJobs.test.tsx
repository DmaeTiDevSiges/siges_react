import { render, screen } from '@testing-library/react';

jest.mock('@react-pdf/renderer', () => require('../../tests/reactPdfStub'));

import { ResponsibleToolsDocument } from './ResponsibleToolsDocument';
import { AssetLoanReportDocument } from './AssetLoanReportDocument';
import { OrdersListDocument } from './OrdersListDocument';
import { RequestsListDocument } from './RequestsListDocument';

describe('Ferramentas por responsável', () => {
    it('mostra o cargo abaixo do nome', () => {
        render(<ResponsibleToolsDocument userName="Ana" items={[]} userJobCode="TEC-II" />);
        expect(screen.getByText('TEC-II')).toBeInTheDocument();
    });
    it('sem cargo não muda', () => {
        render(<ResponsibleToolsDocument userName="Ana" items={[]} />);
        expect(screen.getByText('Ana')).toBeInTheDocument();
        expect(screen.queryByText('TEC-II')).not.toBeInTheDocument();
    });
});

describe('Empréstimo de ativo', () => {
    const loan = (over: Record<string, unknown> = {}) => ({
        id: '1', recordType: 'loan', status: 'returned', borrowerName: 'Destinatário Externo',
        inspectorDeliveryName: 'Ana', inspectorReturnName: 'Bia',
        signatureDeliverySignerName: 'Ana', signatureReturnSignerName: 'Outra Pessoa',
        signatureRecipientSignerName: 'Destinatário Externo', ...over,
    }) as any;
    const doc = (props: Record<string, unknown> = {}) =>
        render(<AssetLoanReportDocument loan={loan()} asset={null} beforeItems={[]} afterItems={[]} {...props} />);

    it('cargo nos vistoriadores; na assinatura só quando quem assinou é o vistoriador', () => {
        doc({ inspectorJobs: { delivery: 'LID', return: 'SUP' } });
        // entrega: cartão + assinatura; devolução: só o cartão (assinou outra pessoa)
        expect(screen.getAllByText('LID')).toHaveLength(2);
        expect(screen.getAllByText('SUP')).toHaveLength(1);
    });
    it('sem cargos não há linha extra', () => {
        doc();
        expect(screen.queryByText('LID')).not.toBeInTheDocument();
    });
});

describe.each([
    ['Lista de OS', (leaderJobs?: Record<string, string>) =>
        <OrdersListDocument orders={[{ id: '1', teamLeaderId: '7', teamLeaderNameShort: 'João', requesterName: 'Cliente' }]} leaderJobs={leaderJobs} />],
    ['Lista de SS', (leaderJobs?: Record<string, string>) =>
        <RequestsListDocument requests={[{ id: '1', teamLeaderId: '7', teamLeaderNameShort: 'João', requesterName: 'Cliente' }]} leaderJobs={leaderJobs} />],
])('%s', (_name, doc) => {
    it('mostra o cargo abaixo do líder', () => {
        render(doc({ '7': 'LID' }));
        expect(screen.getByText('João')).toBeInTheDocument();
        expect(screen.getByText('LID')).toBeInTheDocument();
    });
    it('sem cargo não muda', () => {
        render(doc());
        expect(screen.getByText('João')).toBeInTheDocument();
        expect(screen.queryByText('LID')).not.toBeInTheDocument();
    });
});
