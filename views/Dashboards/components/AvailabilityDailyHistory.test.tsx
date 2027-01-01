import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const mockData = { getDailyAvailability: jest.fn() };
jest.mock('../../../services/dataService', () => ({ dataService: mockData }));
const mockExcel = jest.fn();
const mockDownload = jest.fn();
const mockPdf = jest.fn();
const mockToastError = jest.fn();
jest.mock('../../../utils/ExcelExportUtils', () => ({ ExcelExportUtils: { exportToExcel: (...a: unknown[]) => mockExcel(...a) } }));
jest.mock('../../../utils/FileUtils', () => ({ FileUtils: { downloadFile: (...a: unknown[]) => mockDownload(...a) } }));
jest.mock('../../../utils/PdfImageUtils', () => ({ getLogoBase64: async () => 'logo' }));
jest.mock('@react-pdf/renderer', () => ({ pdf: (doc: unknown) => mockPdf(doc) }));
jest.mock('../../../components/reports/DailyAvailabilityDocument', () => ({ DailyAvailabilityDocument: () => null }));
jest.mock('sonner', () => ({ toast: { error: (m: string) => mockToastError(m) } }));
jest.mock('../../../utils/formatters', () => ({
    ...jest.requireActual('../../../utils/formatters'),
    getBrazilDateInputValue: () => '2026-12-03',
}));

import type { DailyAvailabilityAsset } from '../../../types';
import { AvailabilityDailyHistory } from './AvailabilityDailyHistory';

const asset = (id: string, unitId: string, unitDescription: string, unitTypeParentId: string, states: (boolean | null)[]): DailyAvailabilityAsset => ({
    id, unitId, unitDescription, unitTypeParentId, subDescription: `GMB ${id}`,
    days: states.map((isAvailable, i) => ({
        day: `2026-12-0${i + 1}`, isAvailable, rate: 1, isCountable: true, isEstimated: i === 0, comments: null,
        // informe só no dia 1: os demais repetem a situação
        reportedAt: isAvailable === null ? null : '2026-12-01T08:00:00',
        since: isAvailable === false ? '2026-11-30T09:15:00' : null, reason: isAvailable === false ? 'Motor queimado' : null,
    })),
});
const north = asset('1', '10', 'EBAB Norte', '1', [true, false, false]);
const south = asset('2', '20', 'EBAT Sul', '2', [true, true, true]);

const history = (props: Partial<React.ComponentProps<typeof AvailabilityDailyHistory>> = {}) => (
    <AvailabilityDailyHistory systemParentId="9" sectorId="3" sectorName="Bombeamento" unitTypeIds={[]} unitTypeLabel="" {...props} />
);
const open = (props: Parameters<typeof history>[0] = {}) => render(history(props), {
    wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
});
let client: QueryClient;
const table = () => screen.findByRole('table');

beforeEach(() => {
    jest.clearAllMocks();
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    mockData.getDailyAvailability.mockResolvedValue([north, south]);
});

it('mostra média do mês, melhor e pior dia e uma linha por unidade', async () => {
    open();
    const headers = within(await table()).getAllByRole('rowheader');
    expect(headers.map(h => h.textContent)).toEqual(['Unidades', 'EBAB Norte', 'EBAT Sul']);
    expect(screen.getByText('Média do mês').parentElement).toHaveTextContent('67%');
    expect(screen.getByText('Melhor dia').parentElement).toHaveTextContent('01/12 (100%)');
    expect(screen.getByText('Pior dia').parentElement).toHaveTextContent('02/12 (50%)');
    expect(mockData.getDailyAvailability).toHaveBeenCalledWith('9', '3', '2026-12');
});

it('troca o mês', async () => {
    open();
    await table();
    fireEvent.click(screen.getByRole('button', { name: 'Mês anterior' }));
    await waitFor(() => expect(mockData.getDailyAvailability).toHaveBeenLastCalledWith('9', '3', '2026-11'));
    fireEvent.click(await screen.findByRole('button', { name: 'Próximo mês' }));
    expect(screen.getByRole('button', { name: 'Próximo mês' })).toBeDisabled();
});

it('acompanha o setor do painel sem perder o mês escolhido', async () => {
    const view = open();
    await table();
    fireEvent.click(screen.getByRole('button', { name: 'Mês anterior' }));
    view.rerender(history({ sectorId: '4', sectorName: 'Subestação' }));
    await waitFor(() => expect(mockData.getDailyAvailability).toHaveBeenLastCalledWith('9', '4', '2026-11'));
});

it('sem setor pede para escolher; com o painel carregando não consulta', () => {
    const view = open({ sectorId: '', sectorName: '' });
    expect(screen.getByText('Escolha um setor nos cartões acima')).toBeInTheDocument();
    view.rerender(history({ isLoading: true }));
    expect(screen.queryByText('Escolha um setor nos cartões acima')).not.toBeInTheDocument();
    expect(mockData.getDailyAvailability).not.toHaveBeenCalled();
});

it('o toque em um dia mostra o ativo parado, desde quando e o motivo', async () => {
    open();
    await table();
    fireEvent.click(screen.getByRole('button', { name: /^EBAB Norte, 02\/12/ }));
    const dialog = await screen.findByTestId('daily-availability-day');
    expect(dialog).toHaveTextContent('GMB 1');
    expect(dialog).toHaveTextContent('30/11/2026');
    expect(dialog).toHaveTextContent('Motor queimado');
});

it('dia sem ativo parado diz isso', async () => {
    open();
    await table();
    fireEvent.click(screen.getByRole('button', { name: /^Unidades, 01\/12/ }));
    expect(await screen.findByText('Nenhum ativo indisponível neste dia')).toBeInTheDocument();
});

it('dia sem dados não diz que estava tudo disponível', async () => {
    mockData.getDailyAvailability.mockResolvedValue([asset('1', '10', 'EBAB Norte', '1', [null, true, true])]);
    open();
    await table();
    const cell = screen.getByRole('button', { name: 'EBAB Norte, 01/12: sem dados' });
    expect(cell).toHaveTextContent('–');
    fireEvent.click(cell);
    expect(await screen.findByText('Sem informes até este dia')).toBeInTheDocument();
});

it('marca dia estimado, repetido e parcial', async () => {
    open();
    await table();
    expect(screen.getByRole('button', { name: 'EBAT Sul, 01/12: 100%, estimado' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'EBAT Sul, 02/12: 100%, sem informe novo' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'EBAT Sul, 03/12: 100%, sem informe novo, parcial' })).toBeInTheDocument();
});

it.each([['sem ativos', []], ['sem informes', [asset('1', '10', 'EBAB Norte', '1', [null, null])]]])('mês %s avisa que não há dados', async (_name, assets) => {
    mockData.getDailyAvailability.mockResolvedValue(assets);
    open();
    expect(await screen.findByText('Sem dados neste mês')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
});

it('no erro, permite tentar novamente', async () => {
    mockData.getDailyAvailability.mockRejectedValueOnce(new Error('rede'));
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Tentar novamente' }));
    expect(await table()).toBeInTheDocument();
});

it('respeita o tipo de unidade do painel', async () => {
    open({ unitTypeIds: ['2'] });
    await table();
    expect(screen.queryByRole('rowheader', { name: 'EBAB Norte' })).not.toBeInTheDocument();
    expect(screen.getByText('Média do mês').parentElement).toHaveTextContent('100%');
});

it('a unidade escolhida restringe a tabela e o resumo', async () => {
    open();
    await table();
    fireEvent.click(screen.getByText('Todas as unidades', { selector: 'span' }));
    const options = await screen.findAllByText('EBAB Norte', { ignore: 'option' });
    fireEvent.click(options[options.length - 1]);
    await waitFor(() => expect(screen.queryByRole('rowheader', { name: 'EBAT Sul' })).not.toBeInTheDocument());
    expect(screen.getByText('Média do mês').parentElement).toHaveTextContent('33%');
});

it('exporta PDF e Excel só com o recorte filtrado', async () => {
    mockPdf.mockReturnValue({ toBlob: async () => 'blob' });
    open({ unitTypeIds: ['2'], unitTypeLabel: 'Água' });
    await table();
    expect(screen.getByText('Só unidades do tipo Água')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Excel/ }));
    await waitFor(() => expect(mockExcel).toHaveBeenCalled());
    const [rows, filename] = mockExcel.mock.calls[0];
    expect(rows.map((r: Record<string, unknown>) => r.Unidade)).toEqual(['EBAT Sul', 'Unidades (Só unidades do tipo Água)']);
    expect(filename).toBe('Disponibilidade_Diaria_Bombeamento_2026-12');

    fireEvent.click(screen.getByRole('button', { name: /PDF/ }));
    await waitFor(() => expect(mockDownload).toHaveBeenCalledWith('blob', 'Disponibilidade_Diaria_Bombeamento_2026-12.pdf'));
    expect(mockPdf.mock.calls[0][0].props).toMatchObject({ sectorName: 'Bombeamento', monthLabel: '12/2026', logoBase64: 'logo', scopeLabel: 'Só unidades do tipo Água' });
    expect(mockPdf.mock.calls[0][0].props.summary.units).toHaveLength(1);
});

it('avisa quando o PDF falha', async () => {
    mockPdf.mockReturnValue({ toBlob: async () => { throw new Error('x'); } });
    open();
    await table();
    fireEvent.click(screen.getByRole('button', { name: /PDF/ }));
    await waitFor(() => expect(mockToastError).toHaveBeenCalledWith('Não foi possível gerar o arquivo.'));
});

it('sem dados, não deixa exportar', async () => {
    mockData.getDailyAvailability.mockResolvedValue([]);
    open();
    await screen.findByText('Sem dados neste mês');
    expect(screen.getByRole('button', { name: /PDF/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Excel/ })).toBeDisabled();
});

it('usa os mesmos limites de cor do painel', async () => {
    const units = [['1', 0.85], ['2', 0.84], ['3', 0.51], ['4', 0.5]].map(([id, rate]) => {
        const a = asset(String(id), String(id), `U${id}`, '1', [true]);
        return { ...a, days: a.days.map(d => ({ ...d, rate: Number(rate) })) };
    });
    mockData.getDailyAvailability.mockResolvedValue(units);
    open();
    await table();
    const tone = (id: string) => screen.getByRole('button', { name: new RegExp(`^U${id}, 01/12`) }).className.match(/bg-(\w+)-soft/)?.[1];
    expect(['1', '2', '3', '4'].map(tone)).toEqual(['success', 'warning', 'warning', 'danger']);
});

it('o gráfico usa as colunas da tabela, com um só eixo de dias', async () => {
    open();
    const grid = await table();
    const plot = within(grid).getByRole('button', { name: /^Gráfico, 01\/12/ }).closest('td');
    expect(plot).toHaveAttribute('colspan', '3');
    expect(screen.getAllByText('01')).toHaveLength(1);
    fireEvent.click(within(grid).getByRole('button', { name: /^Gráfico, 02\/12/ }));
    expect(await screen.findByTestId('daily-availability-day')).toHaveTextContent('GMB 1');
});

it.each(['Média do mês', 'Melhor dia', 'Pior dia'])('no celular, %s fica em um cartão próprio com contorno', async label => {
    open();
    await table();
    const card = screen.getByRole('group', { name: label });
    expect(card).toHaveTextContent('%');
    expect(card).toHaveClass('border');
});

it('em tela larga, os números do mês ficam à esquerda do gráfico', async () => {
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({ matches: true, media: query, addEventListener: jest.fn(), removeEventListener: jest.fn() })) as unknown as typeof window.matchMedia;
    try {
        open();
        const inTable = within(await table());
        ['Média do mês', 'Melhor dia', 'Pior dia'].forEach(label => expect(inTable.getByRole('group', { name: label })).toHaveTextContent('%'));
        expect(screen.getAllByRole('group', { name: 'Média do mês' })).toHaveLength(1);
    } finally {
        window.matchMedia = original;
    }
});

it('só a linha do setor tem a divisória embaixo', async () => {
    open();
    const divided = within(await table()).getAllByRole('rowheader').filter(h => h.closest('tr')!.className.includes('border-b'));
    expect(divided.map(h => h.textContent)).toEqual(['Unidades']);
});

it('o cabeçalho não mostra o texto "Unidade" sobre a coluna dos nomes', async () => {
    open();
    const headers = within(await table()).getAllByRole('columnheader').map(h => h.textContent);
    expect(headers).not.toContain('Unidade');
    expect(headers).toContain('Média');
});

describe('mais de uma unidade no filtro', () => {
    const units = ['EBAB Norte', 'EBAT Sul', 'ETA Leste', 'ETA Oeste', 'EBE Centro'];
    const pick = (name: string) => fireEvent.click(screen.getByRole('option', { name: new RegExp(name) }));
    const rows = () => screen.getAllByRole('rowheader').map(h => h.textContent);
    const openFilter = async () => {
        mockData.getDailyAvailability.mockResolvedValue(units.map((u, i) => asset(String(i), String(i), u, '1', [i > 0, true, true])));
        open();
        await table();
        fireEvent.click(screen.getByRole('combobox', { name: 'Unidades' }));
    };

    it('soma as unidades escolhidas e limpar volta para todas', async () => {
        await openFilter();
        pick('EBAB Norte');
        expect(rows()).toEqual(['Unidades', 'EBAB Norte']);
        expect(screen.getByText('Só a unidade EBAB Norte')).toBeInTheDocument();
        pick('EBAT Sul');
        expect(rows()).toEqual(['Unidades', 'EBAB Norte', 'EBAT Sul']);
        expect(screen.getByText('Só as unidades EBAB Norte, EBAT Sul')).toBeInTheDocument();
        expect(screen.getByText('Pior dia').parentElement).toHaveTextContent('01/12 (50%)');
        fireEvent.click(screen.getByRole('button', { name: 'Limpar seleção' }));
        expect(rows()).toHaveLength(6);
        expect(screen.queryByText(/^Só /)).not.toBeInTheDocument();
    });

    it('com muitas unidades o recorte mostra a quantidade; com todas, some', async () => {
        await openFilter();
        units.slice(0, 4).forEach(pick);
        expect(screen.getByText('Só 4 de 5 unidades')).toBeInTheDocument();
        pick(units[4]);
        expect(screen.queryByText(/^Só /)).not.toBeInTheDocument();
        expect(rows()).toHaveLength(6);
    });
});
