import React, { useEffect, useRef, useState } from 'react';
import { CENTRAL_ITEMS_PAGE, type CentralBlock, type CentralItem } from '../../../utils/managementCentral';
import { Button } from '../../ui/Button';
import { CompanyAvatar } from '../../ui/CompanyAvatar';
import { Skeleton } from '../../ui/Skeleton';

/** Peças do bloco "Precisa de você" da Central de Gestão. */

export type CentralTone = 'danger' | 'warning';

const TONES: Record<CentralTone, { icon: string; text: string }> = {
    danger: { icon: 'bg-danger-soft text-danger-strong', text: 'text-danger-strong' },
    warning: { icon: 'bg-warning-soft text-warning-strong', text: 'text-warning-strong' },
};

const Icon: React.FC<{ name: string; className: string }> = ({ name, className }) => (
    <span aria-hidden="true" className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${className}`}>
        <span className="material-symbols-outlined text-[22px]">{name}</span>
    </span>
);

interface AlertRowProps {
    title: string;
    icon: string;
    tone: CentralTone;
    block: CentralBlock;
    selected: boolean;
    onSelect: () => void;
}

export const AlertRow: React.FC<AlertRowProps> = ({ title, icon, tone, block, selected, onSelect }) => (
    <button
        type="button"
        onClick={onSelect}
        aria-pressed={selected}
        className={`flex min-h-[72px] w-full cursor-pointer items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${selected ? 'bg-brand-soft' : 'hover:bg-surface-2'}`}
    >
        <Icon name={icon} className={TONES[tone].icon} />
        <span className="min-w-0 flex-1">
            <span className="block text-body font-medium text-fg">{title}</span>
            <span className="block text-label font-normal text-fg-muted">{block.hint}</span>
        </span>
        <span className={`text-display tabular-nums ${block.total > 0 ? TONES[tone].text : 'text-fg-muted'}`}>{block.total}</span>
    </button>
);

export const AlertLoading: React.FC<{ title: string }> = ({ title }) => (
    <div role="status" aria-label={`Carregando: ${title}`} className="flex min-h-[72px] items-center gap-3 px-3 py-2.5">
        <Skeleton variant="circular" width={44} height={44} />
        <Skeleton className="flex-1" count={2} />
    </div>
);

/** Falha de UM bloco: os outros seguem na tela. */
export const BlockError: React.FC<{ title: string; onRetry: () => void; retrying?: boolean }> = ({ title, onRetry, retrying }) => (
    <div role="alert" className="flex min-h-[72px] flex-wrap items-center gap-3 px-3 py-2.5">
        <Icon name="cloud_off" className="bg-surface-2 text-fg-muted" />
        <span className="min-w-[180px] flex-1">
            <span className="block text-body font-medium text-fg">{title}</span>
            <span className="block text-label font-normal text-fg-muted">Não foi possível carregar. Confira a conexão.</span>
        </span>
        <Button variant="secondary" onClick={onRetry} loading={retrying} aria-label={`Tentar de novo: ${title}`}>Tentar de novo</Button>
    </div>
);

interface AlertItemsProps {
    block: CentralBlock;
    tone: CentralTone;
    /** Sem rótulo, não há botão. */
    panelLabel?: string;
    onOpenItem: (item: CentralItem) => void;
    onOpenPanel: () => void;
}

export const AlertItems: React.FC<AlertItemsProps> = ({ block, tone, panelLabel, onOpenItem, onOpenPanel }) => {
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
            {items.length === 0 && <p className="text-body text-fg-muted">Nada pendente aqui.</p>}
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
