import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

const mockSignOut = jest.fn();
jest.mock('../../services/dataService', () => ({ dataService: { signOut: (...a: unknown[]) => mockSignOut(...a) } }));
jest.mock('../../services/core/supabase', () => ({
    supabase: { auth: { getSession: async () => ({ data: { session: null }, error: null }) } },
    readStoredSessionUserId: async () => null,
}));

import { clearOfflineData } from '../../services/offline/offlineAuth';
import { getOutbox, initOfflineSync } from '../../services/offline/offlineSync';
import { isAccessSuspended, markAccessSuspended } from '../../services/core/accessSuspension';
import { AccessSuspendedScreen } from './AccessSuspendedScreen';

const enqueue = (n: number) => act(async () => {
    for (let i = 0; i < n; i++) await getOutbox()!.enqueue({ method: 'updateVehicleKm', args: [i], userUuid: 'u1' });
});
const queued = async () => (await getOutbox()!.summary()).total;

describe('AccessSuspendedScreen', () => {
    let confirm: jest.SpyInstance;
    beforeAll(() => initOfflineSync({}));
    beforeEach(async () => {
        localStorage.clear();
        await act(async () => { for (const op of await getOutbox()!.list()) await getOutbox()!.remove(op.id); });
        // Como o signOut real: apaga os dados baixados do aparelho.
        mockSignOut.mockReset().mockImplementation(() => clearOfflineData());
        confirm = jest.spyOn(window, 'confirm').mockReturnValue(true);
    });
    afterEach(() => confirm.mockRestore());

    it('mostra a mensagem e nenhum botão além de Sair', () => {
        render(<AccessSuspendedScreen userUuid="u1" />);
        expect(screen.getByText('Seu acesso está suspenso. Fale com o administrador da sua empresa.')).toBeInTheDocument();
        expect(screen.getAllByRole('button').map(b => b.textContent)).toEqual(['Sair']);
        expect(screen.queryByText(/sem internet/)).toBeNull();
    });

    it.each([
        [1, 'Há 1 alteração feita sem internet guardada neste aparelho. Ela será enviada quando seu acesso for liberado e você entrar de novo.'],
        [3, 'Há 3 alterações feitas sem internet guardadas neste aparelho. Elas serão enviadas quando seu acesso for liberado e você entrar de novo.'],
    ])('avisa das alterações guardadas (%s)', async (n, text) => {
        await enqueue(n);
        render(<AccessSuspendedScreen userUuid="u1" />);
        expect(screen.getByText(text)).toBeInTheDocument();
    });

    it('sair com pendências mantém a fila no aparelho', async () => {
        await enqueue(2);
        render(<AccessSuspendedScreen userUuid="u1" />);
        fireEvent.click(screen.getByRole('button', { name: 'Sair' }));
        await waitFor(() => expect(mockSignOut).toHaveBeenCalledWith('u1', false));
        await act(async () => { await mockSignOut.mock.results[0].value; });
        expect(await queued()).toBe(2);
    });

    it('desistir da confirmação não sai', async () => {
        confirm.mockReturnValue(false);
        markAccessSuspended();
        await enqueue(1);
        render(<AccessSuspendedScreen userUuid="u1" />);
        fireEvent.click(screen.getByRole('button', { name: 'Sair' }));
        await waitFor(() => expect(confirm).toHaveBeenCalled());
        await waitFor(() => expect(screen.getByRole('button', { name: 'Sair' })).toBeEnabled());
        expect(mockSignOut).not.toHaveBeenCalled();
        expect(isAccessSuspended()).toBe(true);
    });

    it('sem sessão, sair ainda limpa a marca e volta ao início', async () => {
        markAccessSuspended();
        render(<AccessSuspendedScreen />);
        fireEvent.click(screen.getByRole('button', { name: 'Sair' }));
        await waitFor(() => expect(mockSignOut).toHaveBeenCalledWith(undefined, false));
        expect(isAccessSuspended()).toBe(false);
    });
});
