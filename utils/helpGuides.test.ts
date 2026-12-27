import * as fs from 'fs';
import * as path from 'path';
import { HELP_GUIDES, HELP_TOPICS, groupGuides, guideForScreen, screenHasGuide, searchGuides, visibleGuides } from './helpGuides';

const DIR = path.join(__dirname, '../public/guides');
const all = () => true;
const none = () => false;

describe('catálogo da Ajuda', () => {
    it('todo manual tem o arquivo, e todo arquivo está no catálogo', () => {
        const files = fs.readdirSync(DIR).sort();
        expect(HELP_GUIDES.map(g => `${g.id}.pdf`).sort()).toEqual(files);
        for (const file of files) {
            expect(fs.readFileSync(path.join(DIR, file)).subarray(0, 5).toString()).toBe('%PDF-');
        }
    });

    it('os manuais somam menos de 10 MB (vão dentro do APK)', () => {
        const total = fs.readdirSync(DIR).reduce((sum, f) => sum + fs.statSync(path.join(DIR, f)).size, 0);
        expect(total).toBeLessThan(10 * 1024 * 1024);
    });

    it('todo assunto tem manual', () => {
        for (const topic of HELP_TOPICS) expect(HELP_GUIDES.some(g => g.topic === topic)).toBe(true);
    });
});

describe('quem vê cada manual', () => {
    it('manual de cadastro só aparece para quem pode cadastrar', () => {
        expect(visibleGuides(none).map(g => g.id)).not.toContain('unit-sector-and-position');
        expect(visibleGuides(none)).toHaveLength(HELP_GUIDES.length - 1);
        expect(visibleGuides(key => key === 'units_assets_tags')).toHaveLength(HELP_GUIDES.length);
    });
});

describe('manual de cada tela', () => {
    it.each([
        ['dashboard', 'start-and-finish-visit'],
        ['order-visit-execute', 'start-and-finish-visit'],
        ['service-request-create', 'service-request-to-order'],
        ['unit-details', 'unit-sector-and-position'],
    ])('%s abre %s', (screen, id) => {
        expect(guideForScreen(screen, all)?.id).toBe(id);
    });

    it('sem permissão ou sem manual, não há o que abrir', () => {
        expect(guideForScreen('unit-details', none)).toBeUndefined();
        expect(guideForScreen('settings', all)).toBeUndefined();
    });
});

it('screenHasGuide: só as telas com manual', () => {
    expect(['dashboard', 'unit-details'].map(screenHasGuide)).toEqual([true, true]);
    expect(['settings', 'orders-dashboard', 'help'].map(screenHasGuide)).toEqual([false, false, false]);
});

describe('busca', () => {
    const ids = (term: string) => searchGuides(HELP_GUIDES, term).map(g => g.id);

    it('ignora acento e maiúsculas', () => {
        expect(ids('ORCAMENTOS')).toContain('budgets');
        expect(ids('posicao')).toContain('unit-sector-and-position');
    });

    it('acha pela descrição e pelo assunto', () => {
        expect(ids('nota fiscal')).toContain('direct-purchase');
        expect(ids('compras')).toContain('purchase-with-authorization');
    });

    it('acha com as palavras em qualquer ordem', () => {
        expect(ids('visita encerrar')).toContain('start-and-finish-visit');
    });

    it('vazia mostra tudo; sem resultado, nada', () => {
        expect(ids('  ')).toHaveLength(HELP_GUIDES.length);
        expect(ids('xyz')).toEqual([]);
    });
});

it('groupGuides separa por assunto, sem assunto vazio', () => {
    const groups = groupGuides(HELP_GUIDES.filter(g => g.topic === 'Compras e serviços'));
    expect(groups.map(g => g.topic)).toEqual(['Compras e serviços']);
    expect(groups[0].guides).toHaveLength(3);
});
