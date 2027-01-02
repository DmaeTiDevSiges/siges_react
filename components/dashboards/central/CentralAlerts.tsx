import React, { useEffect, useRef, useState } from 'react';
import { CENTRAL_ITEMS_PAGE, companyCounts, type CentralBlock, type CentralItem, type CentralSection } from '../../../utils/managementCentral';
import { useDraggableScroll } from '../../../hooks/useDraggableScroll';
import { Button } from '../../ui/Button';
import { CompanyAvatar } from '../../ui/CompanyAvatar';
import { Skeleton } from '../../ui/Skeleton';

/** Peças do bloco "Precisa de você" da Central de Gestão. */

export type CentralTone = 'danger' | 'warning' | 'success';

const TONES: Record<CentralTone, { icon: string; text: string }> = {
    danger: { icon: 'bg-danger-soft text-danger-strong', text: 'text-danger-strong' },
    warning: { icon: 'bg-warning-soft text-warning-strong', text: 'text-warning-strong' },
    success: { icon: 'bg-success-soft text-success-strong', text: 'text-success-strong' },
};

const Icon: React.FC<{ name: string; className: string }> = ({ name, className }) => (
    <span aria-hidden="true" className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${className}`}>
        <span className="material-symbols-outlined text-[22px]">{name}</span>
    </span>
);

/** Mesma largura para todos: dividem a linha quando cabem e rolam quando não cabem. */
const CARD_SIZE = 'w-[240px] shrink-0 rounded-card lg:w-auto lg:min-w-[220px] lg:flex-1';

/** Linha de cartões que rola na horizontal, também arrastando com o mouse. */
export const AlertCards: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const scroll = useDraggableScroll();
    return (
        <div
            ref={scroll.ref}
            onMouseDown={scroll.onMouseDown}
            onTouchStart={scroll.onTouchStart}
            onClickCapture={scroll.onClickCapture}
            className="no-scrollbar -mx-4 flex cursor-grab items-stretch gap-3 overflow-x-auto px-4 py-1 touch-auto active:cursor-grabbing lg:-mx-1 lg:px-1"
        >
            {children}
        </div>
    );
};

interface AlertCardProps {
    title: string;
    icon: string;
    tone: CentralTone;
    block: CentralBlock;
    selected: boolean;
    onSelect: () => void;
}

export const AlertCard: React.FC<AlertCardProps> = ({ title, icon, tone, block, selected, onSelect }) => (
    <button
        type="button"
        onClick={onSelect}
        aria-pressed={selected}
        className={`grid cursor-pointer grid-cols-[1fr_auto] content-between items-center gap-x-3 gap-y-4 p-4 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${CARD_SIZE} ${selected ? 'bg-brand-soft' : 'bg-surface hover:bg-surface-2'}`}
    >
        <Icon name={icon} className={TONES[tone].icon} />
        {/* Título antes do número na leitura; na tela, o número fica no alto à direita. */}
        <span className="col-span-2 row-start-2 min-w-0 self-start">
            <span className="block text-body font-medium text-fg">{title}</span>
            <span className="block text-label font-normal text-fg-muted">{block.hint}</span>
        </span>
        <span className={`col-start-2 row-start-1 text-display tabular-nums ${block.total > 0 ? TONES[tone].text : 'text-fg-muted'}`}>{block.total}</span>
    </button>
);

export const AlertLoading: React.FC<{ title: string }> = ({ title }) => (
    <div role="status" aria-label={`Carregando: ${title}`} className={`flex flex-col gap-4 bg-surface p-4 ${CARD_SIZE}`}>
        <Skeleton variant="circular" width={44} height={44} />
        <Skeleton count={2} />
    </div>
);

export const AlertError: React.FC<BlockErrorProps> = props => (
    <div className={`bg-surface p-1 ${CARD_SIZE}`}><BlockError {...props} /></div>
);

interface BlockErrorProps { title: string; onRetry: () => void; retrying?: boolean }

/** Falha de UM bloco: os outros seguem na tela. */
export const BlockError: React.FC<BlockErrorProps> = ({ title, onRetry, retrying }) => (
    <div role="alert" className="flex min-h-[72px] flex-wrap items-center gap-3 px-3 py-2.5">
        <Icon name="cloud_off" className="bg-surface-2 text-fg-muted" />
        <span className="min-w-[180px] flex-1">
            <span className="block text-body font-medium text-fg">{title}</span>
            <span className="block text-label font-normal text-fg-muted">Não foi possível carregar. Confira a conexão.</span>
        </span>
        <Button variant="secondary" onClick={onRetry} loading={retrying} aria-label={`Tentar de novo: ${title}`}>Tentar de novo</Button>
    </div>
);

interface AlertHeaderProps {
    title: string;
    /** Todos os itens do alerta: o filtro não muda as quantidades. */
    items: CentralItem[];
    /** Empresa que filtra a lista. */
    company: string | null;
    onSelectCompany: (name: string | null) => void;
}

/** Cabeçalho da lista: título e, à direita, as empresas com a quantidade de cada uma. Tocar filtra; tocar de novo desfaz. */
export const AlertHeader: React.FC<AlertHeaderProps> = ({ title, items, company, onSelectCompany }) => {
    const companies = companyCounts(items);
    return (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <h3 className="text-headline text-fg">{title}</h3>
            {companies.length > 0 && (
                <ul aria-label="Filtrar por empresa" className="flex flex-wrap gap-3 pr-2 pt-2">
                    {companies.map(({ name, logo, count }) => (
                        <li key={name}>
                            <button
                                type="button"
                                onClick={() => onSelectCompany(company === name ? null : name)}
                                aria-pressed={company === name}
                                aria-label={`${name}: ${count}`}
                                title={name}
                                className={`relative block cursor-pointer rounded-2xl p-0.5 transition-opacity focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${company === name ? 'ring-2 ring-brand' : company ? 'opacity-50 hover:opacity-100' : ''}`}
                            >
                                <CompanyAvatar src={logo} name={name} size="sm" />
                                <span className="absolute -right-2 -top-2 flex h-5 min-w-5 items-center justify-center rounded-full bg-brand px-1 text-caption font-semibold tabular-nums text-on-brand">{count}</span>
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
};

/** Um cartão para cada parte do alerta; tocar troca a lista abaixo. */
export const AlertSections: React.FC<{ title: string; sections: CentralSection[]; selectedId: string; onSelect: (id: string) => void }> = ({ title, sections, selectedId, onSelect }) => (
    <div role="group" aria-label={`Partes de ${title}`} className="grid shrink-0 grid-cols-2 gap-3 lg:grid-cols-4">
        {sections.map(section => (
            <button
                key={section.id}
                type="button"
                onClick={() => onSelect(section.id)}
                aria-pressed={selectedId === section.id}
                className={`flex min-w-0 cursor-pointer flex-col justify-between gap-1 rounded-2xl px-4 py-3 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${selectedId === section.id ? 'bg-brand-soft ring-2 ring-inset ring-brand/40' : 'bg-surface hover:bg-brand-soft lg:bg-surface-2'}`}
            >
                <span className="text-label font-normal text-fg">{section.label}</span>
                <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <span className={`text-title tabular-nums ${section.items.length > 0 ? TONES[section.tone].text : 'text-fg-muted'}`}>{section.items.length}</span>
                    <span className="text-label font-semibold tabular-nums text-fg">{section.amount}</span>
                </span>
            </button>
        ))}
    </div>
);

interface AlertItemsProps {
    block: CentralBlock;
    tone: CentralTone;
    emptyText?: string;
    /** Sem rótulo, não há botão. */
    panelLabel?: string;
    onOpenItem: (item: CentralItem) => void;
    onOpenPanel: () => void;
}

export const AlertItems: React.FC<AlertItemsProps> = ({ block, tone, emptyText = 'Nada pendente aqui.', panelLabel, onOpenItem, onOpenPanel }) => {
    const [visible, setVisible] = useState(CENTRAL_ITEMS_PAGE);
    const endRef = useRef<HTMLLIElement>(null);
    const items = block.items.slice(0, visible);
    const hasMore = block.items.length > visible;

    // `visible` nas dependências: se o fim continua à vista depois de crescer, observa de novo e segue.
    useEffect(() => {
        if (!hasMore || !endRef.current) return;
        const observer = new IntersectionObserver(entries => {
            if (entries.some(e => e.isIntersecting)) setVisible(v => v + CENTRAL_ITEMS_PAGE);
        });
        observer.observe(endRef.current);
        return () => observer.disconnect();
    }, [hasMore, visible]);

    return (
        <div className="flex min-h-0 flex-1 flex-col gap-4">
            {/* No computador a lista rola dentro do cartão; tabIndex permite rolar pelo teclado. */}
            {items.length === 0 && <p className="text-body text-fg-muted">{emptyText}</p>}
            {items.length > 0 && <ul tabIndex={0} aria-label="Itens do alerta" className="divide-y divide-line border-t border-line focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
                {items.map(item => {
                    const opens = !!(item.orderId || item.visitId || item.assetId);
                    const content = (
                        <>
                            {item.company && <CompanyAvatar src={item.company.logo} name={item.company.name} size="sm" />}
                            <span className="min-w-0 flex-1">
                                <span className="block text-body font-medium text-fg">{item.title}</span>
                                <span className="line-clamp-2 text-label font-normal text-fg-muted">{item.subtitle}</span>
                            </span>
                            <span className={`shrink-0 text-label font-semibold tabular-nums ${TONES[tone].text}`}>{item.value}</span>
                        </>
                    );
                    return (
                        <li key={item.id}>
                            {opens ? (
                                <button
                                    type="button"
                                    onClick={() => onOpenItem(item)}
                                    className="flex min-h-[60px] w-full cursor-pointer items-center gap-3 py-2.5 text-left transition-colors hover:bg-surface-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
                                >
                                    {content}
                                    <span aria-hidden="true" className="material-symbols-outlined shrink-0 text-[20px] text-fg-subtle">chevron_right</span>
                                </button>
                            ) : (
                                <div className="flex min-h-[60px] items-center gap-3 py-2.5">{content}</div>
                            )}
                        </li>
                    );
                })}
                {hasMore && <li ref={endRef} aria-hidden="true" className="h-10" />}
            </ul>}
            {panelLabel && <div><Button onClick={onOpenPanel}>Abrir {panelLabel}</Button></div>}
        </div>
    );
};
