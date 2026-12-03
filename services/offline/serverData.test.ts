import { registerServerMethod, serverData } from './serverData';

describe('serverData', () => {
    it('sem registro devolve o método do alvo', async () => {
        const target = { getA: async (x: number) => x + 1 };
        expect(await serverData(target).getA(1)).toBe(2);
    });

    it('com registro devolve o registrado, mesmo que o alvo seja trocado depois', async () => {
        const target = { getB: async () => 'alvo' };
        registerServerMethod('getB', async () => 'servidor');
        const reader = serverData(target);
        target.getB = async () => 'cópia';
        expect(await reader.getB()).toBe('servidor');
    });
});
