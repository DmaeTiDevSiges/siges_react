import type { HelpGuide } from '../types';

export const helpGuide = (over: Partial<HelpGuide> & { id: string }): HelpGuide => ({
    title: `Manual ${over.id}`, description: '', topic: 'SS e OS', screens: [], permissionKey: null,
    filePath: 'companies/0/help-guides', fileName: `${over.id}.pdf`, originalFileName: `${over.id}.pdf`,
    fileSizeBytes: 500_000, isAvailable: true, ...over,
});

/** Na ordem em que o banco devolve. */
export const HELP_GUIDES_FIXTURE: HelpGuide[] = [
    helpGuide({ id: '1', title: 'Da SS à OS', description: 'Criar a SS e gerar a OS', screens: ['service-request-create'] }),
    helpGuide({ id: '2', title: 'Orçamentos', description: 'Do rascunho à decisão' }),
    helpGuide({ id: '3', title: 'Iniciar e encerrar a visita', topic: 'Visitas', screens: ['dashboard', 'order-visit-execute'] }),
    helpGuide({ id: '4', title: 'Criar setor e posição', topic: 'Unidades', screens: ['unit-details'], permissionKey: 'units_assets_tags' }),
    helpGuide({ id: '5', title: 'Em preparo', topic: 'Visitas', screens: ['dashboard'], isAvailable: false }),
];
