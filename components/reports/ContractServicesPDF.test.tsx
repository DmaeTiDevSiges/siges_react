import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const mockToBlob = jest.fn();
const mockPdf = jest.fn((_doc: any) => ({ toBlob: mockToBlob }));
const mockGetServices = jest.fn();
const mockDownload = jest.fn();
jest.mock('@react-pdf/renderer', () => ({ ...require('../../tests/reactPdfStub'), pdf: (doc: any) => mockPdf(doc) }));
jest.mock('../../services/dataService', () => ({ dataService: { getContractServices: (id: string) => mockGetServices(id) } }));
jest.mock('../../utils/FileUtils', () => ({ FileUtils: { downloadFile: (...a: unknown[]) => mockDownload(...a) } }));
jest.mock('../../utils/PdfImageUtils', () => ({ getLogoBase64: async () => undefined, urlToBase64: async (url: string) => (url ? `base64:${url}` : null) }));

import { ContractServicesDocument } from './ContractServicesDocument';
import { ContractServicesPDFButton } from './ContractServicesPDFButton';

const contract = { id: '12', code: '25.10/12092-0', description: 'Man Eletromec' };
const service = (id: string, serviceCode: string, valueTotal: number) => ({
    id, contractId: '12', serviceId: id, serviceCode, serviceDescription: `Serviço ${id}`, serviceUnit: 'H',
    valueUnit: 47.49, discount: 1, amount: 4224, valueTotal, isAvailable: true, isDeleted: false, versionMode: '',
});

describe('PDF dos serviços do contrato', () => {
    beforeEach(() => jest.clearAllMocks());

    it('ordena pelo código e soma o total previsto', () => {
        render(<ContractServicesDocument contract={contract} services={[service('a', '1.1.10.', 1000), service('b', '1.1.2.', 234.5)]} />);
        expect(screen.getAllByText(/^Serviço [ab]$/).map(e => e.textContent)).toEqual(['Serviço b', 'Serviço a']);
        expect(screen.getByText(/1\.234,50/)).toBeInTheDocument();
        expect(screen.getAllByText('4.224,00')).toHaveLength(2);
        expect(screen.getByText('Man Eletromec')).toBeInTheDocument();
    });

    it('gera com os dados salvos no banco e baixa o arquivo', async () => {
        const saved = [service('a', '1', 10)];
        const blob = new Blob(['x']);
        mockGetServices.mockResolvedValue(saved);
        mockToBlob.mockResolvedValue(blob);
        render(<ContractServicesPDFButton contract={contract} count={1} />);
        fireEvent.click(screen.getByRole('button'));
        await waitFor(() => expect(mockDownload).toHaveBeenCalledWith(blob, expect.stringMatching(/^servicos-contrato_25\.10-12092-0_.*\.pdf$/)));
        expect(mockGetServices).toHaveBeenCalledWith('12');
        expect(mockPdf.mock.calls[0][0].props.services).toBe(saved);
    });

    it.each([
        ['https://r2/logo.png', 'base64:https://r2/logo.png'],
        ['https://via.placeholder.com/150', undefined],
        [undefined, undefined],
    ])('logo da empresa prestadora: %s', async (logoUrl, expected) => {
        mockGetServices.mockResolvedValue([]);
        mockToBlob.mockResolvedValue(new Blob(['x']));
        render(<ContractServicesPDFButton contract={{ ...contract, logoUrl }} count={1} />);
        fireEvent.click(screen.getByRole('button'));
        await waitFor(() => expect(mockDownload).toHaveBeenCalled());
        expect(mockPdf.mock.calls[0][0].props.providerLogoBase64).toBe(expected);
    });

    it('fica desativado sem serviços', () => {
        render(<ContractServicesPDFButton contract={contract} count={0} />);
        expect(screen.getByRole('button')).toBeDisabled();
    });
});
