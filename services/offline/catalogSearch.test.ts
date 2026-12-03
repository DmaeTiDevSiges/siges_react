import { createMemoryStore } from './store/memoryStore';
import { OFFLINE_COLLECTIONS } from './store/offlineStore';
import { searchAssetsOffline } from './offlineCatalog';
import { deviceCatalogDate, readLocalAssets, searchServerFirst, readLocalMaterials, readLocalVehicles, searchCatalogFirst, type LocalSearch } from './catalogSearch';

const SAVED = 1_700_000_000_000;
const local = (patch: Partial<LocalSearch<string>> = {}): LocalSearch<string> => ({ items: ['local'], capped: false, savedAt: SAVED, ...patch });
const run = (readLocal: LocalSearch<string> | null, server: () => Promise<string[]>, failureCount = () => 0) =>
    searchCatalogFirst({ readLocal: async () => readLocal, server, failureCount });

describe('searchCatalogFirst', () => {
    afterEach(() => jest.useRealTimers());

    it('achou no catálogo completo: não chama o servidor', async () => {
        const server = jest.fn(async () => ['servidor']);
        const list = await run(local(), server);
        expect(list).toEqual(['local']);
        expect(server).not.toHaveBeenCalled();
        expect(deviceCatalogDate(list)).toBe(SAVED);
    });

    it('sem catálogo: devolve o servidor', async () => {
        const list = await run(null, async () => ['servidor']);
        expect(list).toEqual(['servidor']);
        expect(deviceCatalogDate(list)).toBeNull();
    });

    it.each([
        ['busca local vazia', local({ items: [] })],
        ['catálogo no teto', local({ capped: true })],
    ])('%s: consulta o servidor', async (_n, found) => {
        expect(await run(found, async () => ['servidor'])).toEqual(['servidor']);
    });

    it.each([[[] as string[], false], [['local'], true]])('servidor passa do prazo: devolve o local %p', async (items, capped) => {
        jest.useFakeTimers();
        const p = run(local({ items: [...items], capped }), () => new Promise<string[]>(() => {}));
        await jest.advanceTimersByTimeAsync(2000);
        expect(await p).toEqual(items);
    });

    it('falha de rede engolida pelo serviço: devolve o local', async () => {
        let failures = 0;
        expect(await run(local({ capped: true }), async () => { failures++; return []; }, () => failures)).toEqual(['local']);
    });

    it('erro de rede lançado: devolve o local', async () => {
        let failures = 0;
        expect(await run(local({ capped: true }), async () => { failures++; throw new Error('Failed to fetch'); }, () => failures)).toEqual(['local']);
    });

    it('erro de permissão sobe', async () => {
        await expect(run(local({ capped: true }), async () => { throw new Error('negado'); })).rejects.toThrow('negado');
    });
});

describe('leitura local dos catálogos', () => {
    const store = createMemoryStore();
    beforeAll(async () => {
        await store.put(OFFLINE_COLLECTIONS.catalog, 'materials:7', [{ code: '1', description: 'Cabo' }]);
        await store.put(OFFLINE_COLLECTIONS.catalog, 'meta:materials:7', { savedAt: SAVED });
        await store.put(OFFLINE_COLLECTIONS.catalog, 'vehicles:3', Array.from({ length: 1000 }, (_, i) => ({ plates: `AAA${i}` })));
        await store.put(OFFLINE_COLLECTIONS.catalog, 'materials:8', []);
    });

    it('materiais do fornecedor, com data', async () => {
        expect(await readLocalMaterials(store, 'cabo', 0, 20, '7')).toMatchObject({ capped: false, savedAt: SAVED, items: [{ code: '1' }] });
    });

    it('veículos no teto', async () => {
        expect(await readLocalVehicles(store, 'AAA1', '3', 5)).toMatchObject({ capped: true });
    });

    it('catálogo guardado vazio não traz itens', async () => {
        expect(await readLocalMaterials(store, '', 0, 20, '8')).toMatchObject({ items: [] });
    });

    it('sem fornecedor, sem empresa ou sem catálogo: null', async () => {
        expect(await readLocalMaterials(store, 'cabo', 0, 20)).toBeNull();
        expect(await readLocalVehicles(store, 'a')).toBeNull();
        expect(await readLocalMaterials(store, 'cabo', 0, 20, '99')).toBeNull();
    });
});

describe('ativos e unidades', () => {
    const store = createMemoryStore();
    beforeAll(async () => {
        await store.put(OFFLINE_COLLECTIONS.catalog, 'assets:unit:13', [{ id: '1', code: 'BB-01', description: 'Bomba' }]);
    });
    afterEach(() => jest.useRealTimers());

    it('unidade baixada, sem setor nem escopo: responde sem o servidor', async () => {
        const server = jest.fn(async () => []);
        const list = await searchCatalogFirst({ readLocal: () => readLocalAssets(store, 'bomba', '13', undefined, null), server, failureCount: () => 0 });
        expect(list).toMatchObject([{ id: '1' }]);
        expect(server).not.toHaveBeenCalled();
    });

    it.each([
        ['com setor', '13', '8', undefined],
        ['com escopo', '13', undefined, ['5']],
        ['escopo vazio', '13', undefined, []],
        ['sem unidade', undefined, undefined, undefined],
        ['unidade não baixada', '99', undefined, undefined],
    ])('%s: não responde pelo catálogo', async (_n, unit, tag, scope) => {
        expect(await readLocalAssets(store, '', unit, tag, scope as string[] | undefined)).toBeNull();
    });

    const slow = (server: () => Promise<any[]>) =>
        searchServerFirst({ server, readLocal: () => searchAssetsOffline(store, 'bomba'), failureCount: () => 0 });

    it('prazo estourado sem unidade devolve ativos baixados', async () => {
        jest.useFakeTimers();
        const p = slow(() => new Promise<any[]>(() => {}));
        await jest.advanceTimersByTimeAsync(2000);
        expect(await p).toMatchObject([{ id: '1' }]);
    });

    it('prazo estourado sem nada local espera o servidor', async () => {
        jest.useFakeTimers();
        const p = searchServerFirst({
            server: () => new Promise<any[]>(r => setTimeout(() => r(['servidor']), 5000)),
            readLocal: async () => [], failureCount: () => 0,
        });
        await jest.advanceTimersByTimeAsync(5000);
        expect(await p).toEqual(['servidor']);
    });

    it('falha de rede engolida devolve o local', async () => {
        let failures = 0;
        const list = await searchServerFirst({
            server: async () => { failures++; return []; },
            readLocal: () => searchAssetsOffline(store, 'bomba'), failureCount: () => failures,
        });
        expect(list).toMatchObject([{ id: '1' }]);
    });
});
