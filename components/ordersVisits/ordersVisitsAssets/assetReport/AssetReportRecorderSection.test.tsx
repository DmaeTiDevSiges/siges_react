import { act, fireEvent, render, screen } from '@testing-library/react';
import { AssetReportRecorderSection } from './AssetReportRecorderSection';

const fns = { onToggle: jest.fn(), onWaive: jest.fn(), onBeforeChange: jest.fn(), onAfterChange: jest.fn(), onCopyBeforeToAfter: jest.fn(), onBlur: jest.fn() };
const show = (over: Record<string, unknown> = {}) => render(
    <AssetReportRecorderSection id="rec" hasRecorder before="" after="" isReadOnly={false} state="missing" physicalMovement={false} waiverReason={null} {...fns} {...over} />,
);
const toggle = () => screen.getByRole('switch', { name: 'Ativo tem registrador' });
const click = async (el: HTMLElement) => { await act(async () => { fireEvent.click(el); }); };
const COPY = 'Copiar valor de Antes para Depois';

beforeEach(() => Object.values(fns).forEach(f => f.mockReset()));

describe('AssetReportRecorderSection', () => {
    it('posição opcional: como antes', async () => {
        show({ state: 'optional' });
        expect(screen.queryByLabelText('obrigatório')).not.toBeInTheDocument();
        expect(screen.getByLabelText('Depois')).toBeEnabled();
        await click(toggle());
        expect(fns.onToggle).toHaveBeenCalledWith(false);
    });

    it('obrigatório sem leitura: só o asterisco e o selo de faltando', () => {
        show();
        expect(screen.getByLabelText('obrigatório')).toBeInTheDocument();
        expect(screen.queryByText('Obrigatório nesta posição')).not.toBeInTheDocument();
        expect(screen.getByLabelText('faltando')).toBeInTheDocument();
    });

    it('somente leitura não acusa falta', () => {
        show({ isReadOnly: true });
        expect(screen.queryByLabelText('faltando')).not.toBeInTheDocument();
        expect(screen.queryByLabelText('obrigatório')).not.toBeInTheDocument();
    });

    it('desligar pede o motivo antes de destravar', async () => {
        show();
        await click(toggle());
        expect(fns.onToggle).not.toHaveBeenCalled();
        const confirm = screen.getByRole('button', { name: 'Confirmar' });
        fireEvent.change(screen.getByLabelText(/Motivo/), { target: { value: '  ' } });
        expect(confirm).toBeDisabled();
        fireEvent.change(screen.getByLabelText(/Motivo/), { target: { value: ' visor quebrado ' } });
        await click(confirm);
        expect(fns.onWaive).toHaveBeenCalledWith('visor quebrado');
    });

    it('cancelar mantém a leitura obrigatória', async () => {
        show();
        await click(toggle());
        await click(screen.getByRole('button', { name: 'Cancelar' }));
        expect(fns.onWaive).not.toHaveBeenCalled();
        expect(fns.onToggle).not.toHaveBeenCalled();
    });

    it('destravado mostra o motivo; ligar volta a cobrar', async () => {
        show({ state: 'waived', hasRecorder: false, waiverReason: 'visor quebrado' });
        expect(screen.getByText('Motivo: visor quebrado')).toBeInTheDocument();
        expect(screen.queryByLabelText('Antes')).not.toBeInTheDocument();
        await click(toggle());
        expect(fns.onToggle).toHaveBeenCalledWith(true);
    });

    it('Depois só é digitado quando o ativo mudou de lugar', () => {
        const { unmount } = show();
        expect(screen.getByLabelText('Depois')).toBeDisabled();
        unmount();
        show({ physicalMovement: true });
        expect(screen.getByLabelText('Depois')).toBeEnabled();
    });

    it('leituras diferentes sem mudança de local: avisa e oferece copiar', async () => {
        show({ state: 'must-match', before: '10', after: '12' });
        expect(screen.getByText('Sem mudança de local, o registrador Depois deve ser igual ao Antes')).toBeInTheDocument();
        await click(screen.getByRole('button', { name: COPY }));
        expect(fns.onCopyBeforeToAfter).toHaveBeenCalled();
    });

    it('leituras iguais com mudança de local: avisa e não oferece copiar', () => {
        show({ state: 'must-differ', physicalMovement: true, before: '10', after: '10' });
        expect(screen.getByText('Ativo movimentado: o registrador Depois deve ser diferente do Antes')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: COPY })).not.toBeInTheDocument();
    });

    it('mostra a última marcação do setor, com unidade e data', () => {
        show({ state: 'optional', unit: 'h', lastReading: { value: 1234.5, at: '2026-12-20T10:00:00' } });
        expect(screen.getByText('Última marcação: 1.234,5 h em 20/12/2026')).toBeInTheDocument();
    });

    it('sem marcação anterior avisa; sem a informação (offline) não mostra nada', () => {
        const { unmount } = show({ lastReading: null });
        expect(screen.getByText('Última marcação: nenhuma neste setor')).toBeInTheDocument();
        unmount();
        show();
        expect(screen.queryByText(/Última marcação/)).not.toBeInTheDocument();
    });

    it('mostra a unidade do setor dentro dos campos Antes e Depois', () => {
        show({ unit: 'h' });
        expect(screen.getAllByText('h')).toHaveLength(2);
        expect(screen.getByLabelText('Antes')).toHaveAccessibleDescription('h');
        expect(screen.getByLabelText('Depois')).toHaveAccessibleDescription('h');
    });

    it('setor sem unidade: campos sem sufixo', () => {
        show({ unit: null });
        expect(screen.getByLabelText('Antes')).not.toHaveAttribute('aria-describedby');
    });
});
