/**
 * Manuais de uso do SIGES (tela Ajuda e botão "?" do topo).
 * O arquivo de cada um é `public/guides/<id>.pdf` e vai dentro do app: abre sem internet no celular.
 * Não confundir com "Manuais" (technical-manuals), que são os dos equipamentos.
 */
export const HELP_TOPICS = ['SS e OS', 'Visitas', 'Compras e serviços', 'Unidades', 'Painéis', 'Avisos'] as const;
export type HelpTopic = typeof HELP_TOPICS[number];

export interface HelpGuide {
    id: string;
    title: string;
    description: string;
    topic: HelpTopic;
    icon: string;
    /** Telas em que o "?" do topo abre este manual. */
    screens?: string[];
    /** Manual de cadastro: só para quem pode criar neste cadastro. */
    createPermission?: string;
}

export const HELP_GUIDES: HelpGuide[] = [
    { id: 'service-request-to-order', topic: 'SS e OS', icon: 'assignment', title: 'Da SS à OS', description: 'Criar a SS, gerar a OS, autorizar, agendar e cancelar', screens: ['service-request-create'] },
    { id: 'schedule', topic: 'SS e OS', icon: 'calendar_month', title: 'Cronograma', description: 'O ano das OS, por unidade e por semana' },
    { id: 'budgets', topic: 'SS e OS', icon: 'request_quote', title: 'Orçamentos', description: 'Do rascunho à decisão' },
    { id: 'transport-cost', topic: 'SS e OS', icon: 'local_shipping', title: 'Custo de transporte', description: 'De onde vem o valor do transporte na OS' },
    { id: 'start-and-finish-visit', topic: 'Visitas', icon: 'engineering', title: 'Iniciar e encerrar a visita', description: 'Do Meu Painel ao envio para revisão', screens: ['dashboard', 'order-visit-execute'] },
    { id: 'asset-report', topic: 'Visitas', icon: 'fact_check', title: 'Relatório do Ativo', description: 'Atividades, leituras, materiais e fotos' },
    { id: 'offline-mode', topic: 'Visitas', icon: 'cloud_off', title: 'Modo offline', description: 'Trabalhar sem internet no celular' },
    { id: 'direct-purchase', topic: 'Compras e serviços', icon: 'receipt_long', title: 'Compra direta de materiais', description: 'Da nota fiscal à entrada no estoque' },
    { id: 'purchase-with-authorization', topic: 'Compras e serviços', icon: 'approval', title: 'Compra com autorização', description: 'Solicitar, autorizar e dar entrada' },
    { id: 'third-party-services', topic: 'Compras e serviços', icon: 'handshake', title: 'Serviços de terceiros', description: 'Nota do prestador e associação às visitas' },
    { id: 'unit-sector-and-position', topic: 'Unidades', icon: 'account_tree', title: 'Criar setor e posição', description: 'Cadastrar e incluir na unidade', screens: ['unit-details'], createPermission: 'units_assets_tags' },
    { id: 'availability-history', topic: 'Unidades', icon: 'monitoring', title: 'Histórico de disponibilidade', description: 'A disponibilidade dia a dia' },
    { id: 'my-dashboard', topic: 'Painéis', icon: 'home', title: 'Meu Painel', description: 'Serviços, visitas e abastecimentos da equipe' },
    { id: 'orders-dashboard', topic: 'Painéis', icon: 'dashboard', title: "Painel de OS's", description: 'O mais urgente primeiro, lista e filtros' },
    { id: 'visits-dashboard', topic: 'Painéis', icon: 'bar_chart', title: 'Painel de Visitas', description: 'Etapas, valores e gráficos' },
    { id: 'app-notices', topic: 'Avisos', icon: 'campaign', title: 'Avisos', description: 'Publicar, repetir e enviar ao WhatsApp' },
];

type CanCreate = (routeKey: string) => boolean;

export const visibleGuides = (canCreate: CanCreate): HelpGuide[] =>
    HELP_GUIDES.filter(g => !g.createPermission || canCreate(g.createPermission));

export const guideForScreen = (screen: string, canCreate: CanCreate): HelpGuide | undefined =>
    visibleGuides(canCreate).find(g => g.screens?.includes(screen));

/** A tela tem manual (sem olhar permissão): só então o topo reserva lugar para o "?". */
export const screenHasGuide = (screen: string): boolean => HELP_GUIDES.some(g => g.screens?.includes(screen));

const plain = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

export const searchGuides = (guides: HelpGuide[], term: string): HelpGuide[] => {
    const words = plain(term).split(/\s+/).filter(Boolean);
    return guides.filter(g => {
        const text = plain(`${g.title} ${g.description} ${g.topic}`);
        return words.every(w => text.includes(w));
    });
};

export const groupGuides = (guides: HelpGuide[]): { topic: HelpTopic; guides: HelpGuide[] }[] =>
    HELP_TOPICS.map(topic => ({ topic, guides: guides.filter(g => g.topic === topic) })).filter(g => g.guides.length > 0);
