import { render, screen } from '@testing-library/react';

jest.mock('@react-pdf/renderer', () => require('../../tests/reactPdfStub'));

import { VisitReportDocument, VisitReportData } from './VisitReportDocument';
import { withServiceInvoiceNumbers } from '../../utils/serviceInvoices';

const doc = (services: VisitReportData['services']) =>
    render(<VisitReportDocument data={{ visit: { id: '1' }, team: [], vehicles: [], services, assets: [] }} />);

describe('Relatório de visita — NF de serviço', () => {
    it('mostra o número da NF e também a observação antiga', () => {
        doc([{ id: '4', serviceDescription: 'Auxiliar mecânica', invoiceNumber: '154', comments: 'NF 1 - ACME' }]);
        expect(screen.getByText('NF 154')).toBeInTheDocument();
        expect(screen.getByText('NF 1 - ACME')).toBeInTheDocument();
        expect(screen.queryByText(/Prestador|saldo/i)).not.toBeInTheDocument();
    });

    it('serviço sem NF não ganha linha', () => {
        doc([{ id: '4', serviceDescription: 'Auxiliar mecânica' }]);
        expect(screen.queryByText(/^NF /)).not.toBeInTheDocument();
    });

    it('cada serviço recebe o número da própria NF', () => {
        const services = [{ id: '4', serviceDescription: 'A' }, { id: '5', serviceDescription: 'B' }];
        expect(withServiceInvoiceNumbers(services, { '4': '154' })).toEqual([
            { id: '4', serviceDescription: 'A', invoiceNumber: '154' },
            { id: '5', serviceDescription: 'B' },
        ]);
    });
});
