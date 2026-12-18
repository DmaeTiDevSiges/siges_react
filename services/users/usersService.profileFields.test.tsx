const mockRow = {
    id: 7, uuid: 'b', name_full: 'Líder Noturno', is_team_leader: true,
    shift_start: '19:00:00', shift_end: '07:00:00', work_regime: '12X36', shift_reference_date: '2026-12-17',
};
jest.mock('../core/supabase', () => {
    const chain: any = new Proxy(() => chain, {
        get: (_t, p) => p === 'then' ? (ok: (v: unknown) => void) => ok({ data: [mockRow], error: null }) : chain,
        apply: () => chain,
    });
    return { supabase: { from: () => chain, storage: { from: () => ({ getPublicUrl: () => ({ data: { publicUrl: '' } }) }) } } };
});

import { usersService } from './usersService';

// O perfil grava estes campos ao salvar: se a lista não os trouxer, o salvamento os apaga.
describe('listas que abrem o perfil trazem liderança e expediente', () => {
    it.each([
        ['getUsers', () => usersService.getUsers()],
        ['getUsersByCompany', () => usersService.getUsersByCompany('1')],
    ])('%s', async (_name, load) => {
        expect((await load())[0]).toMatchObject({
            isTeamLeader: true, shiftStart: '19:00:00', shiftEnd: '07:00:00', workRegime: '12X36', shiftReferenceDate: '2026-12-17',
        });
    });
});
