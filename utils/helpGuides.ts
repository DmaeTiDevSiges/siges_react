import type { HelpGuide } from '../types';

/**
 * Manuais de uso do SIGES (tela Ajuda e botão "?" do topo). Cadastro em Ajustes → Manuais de uso.
 * Não confundir com "Manuais" (technical-manuals), que são os dos equipamentos.
 */

/** Telas que podem ter o "?". As de Gestão ficam fora: o topo delas não tem lugar para ele. */
export const HELP_SCREENS: { value: string; label: string }[] = [
    { value: 'dashboard', label: 'Meu Painel' },
    { value: 'service-request-create', label: 'Nova SS' },
    { value: 'service-request-detail', label: 'SS' },
    { value: 'order-detail', label: 'OS' },
    { value: 'order-visit-execute', label: 'Visita' },
    { value: 'order-visit-asset-report', label: 'Relatório de Ativo' },
    { value: 'units-search', label: 'Unidades' },
    { value: 'unit-details', label: 'Unidade' },
    { value: 'assets-search', label: 'Ativos' },
    { value: 'asset-details', label: 'Ativo' },
    { value: 'materials-search', label: 'Materiais' },
    { value: 'services-invoices', label: 'Serviços de Terceiros' },
    { value: 'tools', label: 'Ferramentas' },
    { value: 'app-notices', label: 'Avisos' },
    { value: 'community', label: 'Comunidade' },
    { value: 'settings', label: 'Ajustes' },
];

const TOPIC_ICONS: Record<string, string> = {
    'SS e OS': 'assignment',
    Visitas: 'engineering',
    'Compras e serviços': 'receipt_long',
    Unidades: 'apartment',
    Painéis: 'dashboard',
    Avisos: 'campaign',
};

/** Assunto criado depois, na tela de cadastro, usa o ícone padrão. */
export const topicIcon = (topic: string): string => TOPIC_ICONS[topic] ?? 'menu_book';

type CanCreate = (routeKey: string) => boolean;

export const visibleGuides = (guides: HelpGuide[], canCreate: CanCreate): HelpGuide[] =>
    guides.filter(g => g.isAvailable && (!g.permissionKey || canCreate(g.permissionKey)));

export const guidesForScreen = (guides: HelpGuide[], screen: string, canCreate: CanCreate): HelpGuide[] =>
    visibleGuides(guides, canCreate).filter(g => g.screens.includes(screen));

const plain = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

export const searchGuides = (guides: HelpGuide[], term: string): HelpGuide[] => {
    const words = plain(term).split(/\s+/).filter(Boolean);
    return guides.filter(g => {
        const text = plain(`${g.title} ${g.description} ${g.topic}`);
        return words.every(w => text.includes(w));
    });
};

/** Assuntos na ordem em que aparecem na lista. */
export const groupGuides = (guides: HelpGuide[]): { topic: string; guides: HelpGuide[] }[] =>
    [...new Set(guides.map(g => g.topic))].map(topic => ({ topic, guides: guides.filter(g => g.topic === topic) }));
