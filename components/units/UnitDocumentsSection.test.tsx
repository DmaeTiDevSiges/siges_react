import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const mockData = {
    getUnitDocuments: jest.fn(),
    getUnitDocumentTypes: jest.fn(),
    uploadUnitDocument: jest.fn(),
    updateUnitDocument: jest.fn(),
    deleteUnitDocument: jest.fn(),
};
let mockAllowed: string[] = [];
let mockOnline = true;
const mockToastError = jest.fn();
const mockToastSuccess = jest.fn();
const mockDownload = jest.fn();
const mockSave = jest.fn();

jest.mock('../../services/dataService', () => ({ dataService: mockData }));
jest.mock('../../services/media/r2Service', () => ({
    r2Service: { downloadFile: (p: string) => mockDownload(p) },
    getMaxUploadBytes: () => 25 * 1024 * 1024,
}));
jest.mock('../../utils/FileUtils', () => ({ FileUtils: { downloadFile: (...a: unknown[]) => mockSave(...a) } }));
jest.mock('../../utils/formatters', () => ({
    ...jest.requireActual('../../utils/formatters'),
    getBrazilDateInputValue: () => '2026-11-26',
}));
jest.mock('../../contexts/PermissionsContext', () => ({
    usePermissions: () => ({
        canCreate: () => mockAllowed.includes('create'),
        canEdit: () => mockAllowed.includes('edit'),
        canDelete: () => mockAllowed.includes('delete'),
    }),
}));
jest.mock('../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({ isConnected: mockOnline }) }));
jest.mock('sonner', () => ({ toast: { error: (m: string) => mockToastError(m), success: (m: string) => mockToastSuccess(m) } }));

import { UnitDocumentsSection } from './UnitDocumentsSection';

const doc = (extra: Record<string, unknown> = {}) => ({
    id: '5', unitId: '9', typeId: '2', typeDescription: 'Laudo', title: 'Laudo SPDA', documentDate: '2026-01-10',
    filePath: 'pasta', fileName: 'arquivo.pdf', originalFileName: 'laudo.pdf', fileSizeBytes: 819200, createdAt: '2026-01-11T08:00:00',
    ...extra,
});

const open = () => render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <UnitDocumentsSection unitId="9" />
    </QueryClientProvider>,
);

const field = (label: RegExp) => screen.getByLabelText(label, { selector: 'input' });
const chooseType = (name: string) => {
    fireEvent.click(screen.getByRole('combobox', { name: /^Tipo( \*)?$/ }));
    fireEvent.click(screen.getByRole('option', { name }));
};
const pickFile = (file: File) => fireEvent.change(field(/Arquivo PDF/), { target: { files: [file] } });
const pdf = () => new File(['%PDF'], 'planta_geral.pdf', { type: 'application/pdf' });

beforeEach(() => {
    jest.clearAllMocks();
    mockAllowed = [];
    mockOnline = true;
    mockData.getUnitDocuments.mockResolvedValue([doc()]);
    mockData.getUnitDocumentTypes.mockResolvedValue([{ id: '1', description: 'Planta', isDeleted: false }]);
    mockData.uploadUnitDocument.mockResolvedValue(undefined);
    mockData.updateUnitDocument.mockResolvedValue(undefined);
    mockData.deleteUnitDocument.mockResolvedValue(undefined);
    mockDownload.mockResolvedValue(new Blob(['x']));
    mockSave.mockResolvedValue(undefined);
});

describe('UnitDocumentsSection — consulta', () => {
    it('carrega dentro da aba, sem cobrir a tela inteira', () => {
        mockData.getUnitDocuments.mockReturnValue(new Promise(() => {}));
        const { container } = open();
        expect(screen.getByAltText('Loading...')).toBeInTheDocument();
        expect(container.querySelector('.fixed.inset-0')).toBeNull();
    });

    it('sem permissão só abre e baixa', async () => {
        open();
        expect(await screen.findByText('Laudo SPDA')).toBeInTheDocument();
        expect(screen.getByText(/10\/01\/2026/)).toBeInTheDocument();
        expect(screen.getByText(/800 KB/)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Abrir' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Baixar' })).toBeInTheDocument();
        for (const name of ['Adicionar', 'Editar', 'Excluir']) expect(screen.queryByRole('button', { name })).toBeNull();
    });

    it('com permissões mostra incluir, editar e excluir', async () => {
        mockAllowed = ['create', 'edit', 'delete'];
        open();
        await screen.findByText('Laudo SPDA');
        for (const name of ['Adicionar', 'Editar', 'Excluir']) expect(screen.getByRole('button', { name })).toBeInTheDocument();
    });

    it('sem internet avisa e não consulta', () => {
        mockOnline = false;
        open();
        expect(screen.getByText('Os documentos exigem conexão com a internet.')).toBeInTheDocument();
        expect(mockData.getUnitDocuments).not.toHaveBeenCalled();
    });

    it('marca vencido só depois da validade', async () => {
        mockData.getUnitDocuments.mockResolvedValue([
            doc({ id: '1', title: 'Antigo', expiresAt: '2026-11-25' }),
            doc({ id: '2', title: 'Vale hoje', expiresAt: '2026-11-26' }),
        ]);
        open();
        await screen.findByText('Antigo');
        expect(screen.getAllByText('Vencido')).toHaveLength(1);
        expect(screen.getByText('Válido até 26/11/2026')).toBeInTheDocument();
    });

    it('lista vazia, busca sem resultado e erro de leitura', async () => {
        mockData.getUnitDocuments.mockResolvedValueOnce([]);
        const first = open();
        expect(await screen.findByText('Nenhum documento nesta unidade.')).toBeInTheDocument();
        first.unmount();

        const second = open();
        await screen.findByText('Laudo SPDA');
        fireEvent.change(screen.getByLabelText('Buscar por título'), { target: { value: 'zzz' } });
        expect(screen.getByText('Nenhum documento encontrado.')).toBeInTheDocument();
        second.unmount();

        mockData.getUnitDocuments.mockRejectedValueOnce(new Error('x'));
        open();
        expect(await screen.findByText('Não foi possível carregar os documentos.')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
        expect(await screen.findByText('Laudo SPDA')).toBeInTheDocument();
    });

    it('baixa com o nome original', async () => {
        open();
        fireEvent.click(await screen.findByRole('button', { name: 'Baixar' }));
        await waitFor(() => expect(mockSave).toHaveBeenCalledWith(expect.any(Blob), 'laudo.pdf'));
        expect(mockDownload).toHaveBeenCalledWith('pasta/arquivo.pdf');
    });

    it('abre em uma aba aberta antes do download e avisa quando falha', async () => {
        const tab = { location: { href: '' }, close: jest.fn() };
        const spy = jest.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);
        (URL as any).createObjectURL = jest.fn(() => 'blob:1');
        (URL as any).revokeObjectURL = jest.fn();
        open();
        fireEvent.click(await screen.findByRole('button', { name: 'Abrir' }));
        expect(spy).toHaveBeenCalled();
        await waitFor(() => expect(tab.location.href).toBe('blob:1'));
        expect(((URL as any).createObjectURL.mock.calls[0][0] as Blob).type).toBe('application/pdf');

        mockDownload.mockRejectedValueOnce(new Error('rede'));
        fireEvent.click(screen.getByRole('button', { name: 'Abrir' }));
        await waitFor(() => expect(mockToastError).toHaveBeenCalledWith('Não foi possível abrir o documento.'));
        expect(tab.close).toHaveBeenCalled();
        spy.mockRestore();
    });
});

describe('UnitDocumentsSection — desktop', () => {
    afterEach(() => { delete (window as any).electronAPI; });

    it('no Electron, Abrir baixa o arquivo sem abrir janela vazia', async () => {
        (window as any).electronAPI = { isElectron: true };
        const spy = jest.spyOn(window, 'open').mockReturnValue(null);
        open();
        fireEvent.click(await screen.findByRole('button', { name: 'Abrir' }));
        await waitFor(() => expect(mockSave).toHaveBeenCalledWith(expect.any(Blob), 'laudo.pdf'));
        expect(spy).not.toHaveBeenCalled();
        spy.mockRestore();
    });
});

describe('UnitDocumentsSection — alterações', () => {
    const openForm = async () => {
        mockAllowed = ['create'];
        open();
        await screen.findByText('Laudo SPDA');
        fireEvent.click(screen.getByRole('button', { name: 'Adicionar' }));
    };

    it('envia com o título sugerido pelo nome do arquivo', async () => {
        await openForm();
        pickFile(pdf());
        expect(field(/Título/)).toHaveValue('planta geral');
        chooseType('Planta');
        fireEvent.change(field(/Data do documento/), { target: { value: '2026-02-01' } });
        fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
        await waitFor(() => expect(mockData.uploadUnitDocument).toHaveBeenCalledWith(
            '9', { typeId: '1', title: 'planta geral', documentDate: '2026-02-01', expiresAt: null },
            expect.any(File), expect.any(Function),
        ));
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    });

    it('não envia sem os obrigatórios nem com validade anterior à data', async () => {
        await openForm();
        pickFile(pdf());
        fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
        expect(screen.getByText('Preencha tipo, título e data do documento.')).toBeInTheDocument();

        chooseType('Planta');
        fireEvent.change(field(/Data do documento/), { target: { value: '2026-02-01' } });
        fireEvent.change(field(/Validade/), { target: { value: '2026-01-31' } });
        fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
        expect(screen.getByText('A validade não pode ser anterior à data do documento.')).toBeInTheDocument();
        expect(mockData.uploadUnitDocument).not.toHaveBeenCalled();
    });

    it('recusa arquivo que não é PDF', async () => {
        await openForm();
        pickFile(new File(['x'], 'foto.pdf.jpg', { type: 'image/jpeg' }));
        expect(screen.getByText('Envie um arquivo PDF.')).toBeInTheDocument();
    });

    it('falha no envio mantém o formulário preenchido', async () => {
        mockData.uploadUnitDocument.mockRejectedValue(new Error('sem permissão'));
        await openForm();
        pickFile(pdf());
        chooseType('Planta');
        fireEvent.change(field(/Data do documento/), { target: { value: '2026-02-01' } });
        fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
        await waitFor(() => expect(mockToastError).toHaveBeenCalledWith('sem permissão'));
        expect(field(/Título/)).toHaveValue('planta geral');
        expect(mockToastSuccess).not.toHaveBeenCalled();
    });

    it('edita mantendo o tipo que foi excluído', async () => {
        mockAllowed = ['edit'];
        open();
        fireEvent.click(await screen.findByRole('button', { name: 'Editar' }));
        expect(screen.queryByLabelText(/Arquivo PDF/)).toBeNull();
        fireEvent.change(field(/Título/), { target: { value: 'Laudo novo' } });
        fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
        await waitFor(() => expect(mockData.updateUnitDocument).toHaveBeenCalledWith(
            '5', { typeId: '2', title: 'Laudo novo', documentDate: '2026-01-10', expiresAt: null }));
    });

    it('exclusão recusada mostra o erro e mantém o item', async () => {
        mockAllowed = ['delete'];
        mockData.deleteUnitDocument.mockRejectedValue(new Error('Nada foi alterado'));
        open();
        fireEvent.click(await screen.findByRole('button', { name: 'Excluir' }));
        fireEvent.click(screen.getByRole('button', { name: 'EXCLUIR' }));
        await waitFor(() => expect(mockData.deleteUnitDocument).toHaveBeenCalledWith('5'));
        await waitFor(() => expect(mockToastError).toHaveBeenCalledWith('Nada foi alterado'));
        expect(screen.getAllByText('Laudo SPDA').length).toBeGreaterThan(0);
        expect(mockToastSuccess).not.toHaveBeenCalled();
    });
});
