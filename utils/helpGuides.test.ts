import { groupGuides, guidesForScreen, searchGuides, topicIcon, visibleGuides } from './helpGuides';
import { HELP_GUIDES_FIXTURE as GUIDES } from './helpGuides.fixture';

const all = () => true;
const none = () => false;
const ids = (guides: { id: string }[]) => guides.map(g => g.id);

describe('quem vê cada manual', () => {
    it('restrito só para quem pode cadastrar; oculto para ninguém', () => {
        expect(ids(visibleGuides(GUIDES, none))).toEqual(['1', '2', '3']);
        expect(ids(visibleGuides(GUIDES, key => key === 'units_assets_tags'))).toEqual(['1', '2', '3', '4']);
    });
});

describe('manuais de cada tela', () => {
    it('acha pela tela, respeitando permissão e situação', () => {
        expect(ids(guidesForScreen(GUIDES, 'dashboard', all))).toEqual(['3']);
        expect(ids(guidesForScreen(GUIDES, 'unit-details', all))).toEqual(['4']);
        expect(guidesForScreen(GUIDES, 'unit-details', none)).toEqual([]);
        expect(guidesForScreen(GUIDES, 'settings', all)).toEqual([]);
    });
});

describe('busca', () => {
    it.each([['ORCAMENTOS', ['2']], ['posicao', ['4']], ['rascunho', ['2']], ['visitas', ['3', '5']], ['visita encerrar', ['3']], ['xyz', []]])('%s', (term, expected) => {
        expect(ids(searchGuides(GUIDES, term))).toEqual(expected);
    });

    it('vazia mostra tudo', () => expect(searchGuides(GUIDES, '  ')).toHaveLength(GUIDES.length));
});

it('separa por assunto na ordem da lista, inclusive assunto novo', () => {
    const extra = { ...GUIDES[0], id: '9', topic: 'Segurança' };
    const groups = groupGuides([...GUIDES, extra]);
    expect(groups.map(g => g.topic)).toEqual(['SS e OS', 'Visitas', 'Unidades', 'Segurança']);
    expect(ids(groups[1].guides)).toEqual(['3', '5']);
});

it('assunto novo tem ícone padrão', () => {
    expect(topicIcon('Visitas')).toBe('engineering');
    expect(topicIcon('Segurança')).toBe('menu_book');
});
