import { act, renderHook } from '@testing-library/react';

const mockData = { changeOrderVisitAsset: jest.fn(), previewOrderVisitAssetSwap: jest.fn() };
const mockToast = { error: jest.fn(), success: jest.fn() };
jest.mock('../services/dataService', () => ({
    dataService: {
        changeOrderVisitAsset: (...a: unknown[]) => mockData.changeOrderVisitAsset(...a),
        previewOrderVisitAssetSwap: (...a: unknown[]) => mockData.previewOrderVisitAssetSwap(...a),
    },
}));
jest.mock('sonner', () => ({ toast: { error: (...a: unknown[]) => mockToast.error(...a), success: (...a: unknown[]) => mockToast.success(...a) } }));

import { useReportSwap } from './useReportSwap';

const summary = { oldAsset: 'A', newAsset: 'B' };
const setup = (flush: jest.Mock = jest.fn().mockResolvedValue(undefined)) => {
    const reload = jest.fn();
    const hook = renderHook(() => useReportSwap('900', flush, reload));
    act(() => hook.result.current.setShowSwapPage(true));
    const select = () => act(async () => { await hook.result.current.handleSelectSwapAsset({ id: 'NOVO' } as never); });
    const confirm = () => act(async () => { await hook.result.current.handleConfirmSwap(); });
    return { ...hook, reload, flush, select, confirm };
};

beforeEach(() => {
    mockData.changeOrderVisitAsset.mockReset().mockResolvedValue(undefined);
    mockData.previewOrderVisitAssetSwap.mockReset().mockResolvedValue(summary);
    Object.values(mockToast).forEach(m => m.mockReset());
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('useReportSwap', () => {
    it('escolher: grava o pendente, pede a prévia e só troca ao confirmar', async () => {
        const { result, reload, flush, select, confirm } = setup();
        await select();
        expect(flush).toHaveBeenCalledTimes(1);
        expect(mockData.previewOrderVisitAssetSwap).toHaveBeenCalledWith('900', 'NOVO');
        expect(result.current.pendingSwap?.summary).toBe(summary);
        expect(mockData.changeOrderVisitAsset).not.toHaveBeenCalled();

        await confirm();
        expect(mockData.changeOrderVisitAsset).toHaveBeenCalledWith('900', 'NOVO');
        expect(mockToast.success).toHaveBeenCalledWith('Ativo alterado com sucesso!');
        expect(result.current.showSwapPage).toBe(false);
        expect(result.current.pendingSwap).toBeNull();
        expect(reload).toHaveBeenCalledTimes(1);
        expect(result.current.isSwapping).toBe(false);
    });

    it('bloqueada: mostra o motivo, mantém a busca e não abre a confirmação', async () => {
        mockData.previewOrderVisitAssetSwap.mockRejectedValueOnce(new Error('já está na visita'));
        const { result, select } = setup();
        await select();
        expect(mockToast.error).toHaveBeenLastCalledWith('já está na visita');
        expect(result.current.pendingSwap).toBeNull();
        expect(result.current.showSwapPage).toBe(true);
    });

    it('pendente que não grava impede a troca', async () => {
        const { select } = setup(jest.fn().mockRejectedValue(new Error('sem rede')));
        await select();
        expect(mockData.previewOrderVisitAssetSwap).not.toHaveBeenCalled();
    });

    it('falha ao confirmar: texto padrão, não recarrega e libera o botão', async () => {
        mockData.changeOrderVisitAsset.mockRejectedValueOnce({});
        const { result, reload, select, confirm } = setup();
        await select();
        await confirm();
        expect(mockToast.error).toHaveBeenLastCalledWith('Erro ao trocar ativo');
        expect(result.current.isSwapping).toBe(false);
        expect(reload).not.toHaveBeenCalled();
    });
});
