const mockWarning = jest.fn();
jest.mock('sonner', () => ({ toast: { warning: (...a: unknown[]) => mockWarning(...a) } }));

import { OFFLINE_SAVED_MESSAGE, createOfflineSavedNotice } from './offlineSavedNotice';

const wait = (ms: number) => jest.advanceTimersByTime(ms);

beforeEach(() => { jest.useFakeTimers(); mockWarning.mockReset(); });
afterEach(() => { jest.useRealTimers(); });

describe('aviso de alterações salvas no aparelho', () => {
    it('texto pedido', () => {
        expect(OFFLINE_SAVED_MESSAGE).toBe('Sem internet: alterações salvas no aparelho. Elas serão enviadas quando a conexão voltar.');
    });

    it('várias gravações sem internet avisam uma vez só', () => {
        const notice = createOfflineSavedNotice();
        notice.show();
        wait(60000);
        notice.show();
        notice.show();
        expect(mockWarning).toHaveBeenCalledTimes(1);
        expect(mockWarning).toHaveBeenCalledWith(OFFLINE_SAVED_MESSAGE, { id: 'offline-saved' });
    });

    it('depois que a conexão volta e se mantém, a próxima queda avisa de novo', () => {
        const notice = createOfflineSavedNotice();
        notice.show();
        notice.connectionChanged(true);
        wait(5000);
        notice.connectionChanged(false);
        notice.show();
        expect(mockWarning).toHaveBeenCalledTimes(2);
    });

    it('volta curta da conexão (sinal oscilando) não repete o aviso', () => {
        const notice = createOfflineSavedNotice();
        notice.show();
        notice.connectionChanged(true);
        wait(4999);
        notice.connectionChanged(false);
        wait(60000);
        notice.show();
        expect(mockWarning).toHaveBeenCalledTimes(1);
    });

    it('atualizações repetidas de "conectado" não adiam a liberação', () => {
        const notice = createOfflineSavedNotice();
        notice.show();
        notice.connectionChanged(true);
        wait(3000);
        notice.connectionChanged(true);
        wait(2000);
        notice.show();
        expect(mockWarning).toHaveBeenCalledTimes(2);
    });
});
