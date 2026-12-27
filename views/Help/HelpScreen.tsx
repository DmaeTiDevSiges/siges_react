import React, { useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { OfflineGuidesCard } from '../../components/help/OfflineGuidesCard';
import { EmptyState } from '../../components/ui/EmptyState';
import { ListRow } from '../../components/ui/ListRow';
import { Loading } from '../../components/ui/Loading';
import { SearchInput } from '../../components/ui/SearchInput';
import { usePermissions } from '../../contexts/PermissionsContext';
import { useHelpGuides } from '../../hooks/useHelpGuides';
import { useOpenHelpGuide } from '../../hooks/useOpenHelpGuide';
import { groupGuides, searchGuides, topicIcon, visibleGuides } from '../../utils/helpGuides';

/** Manuais de uso do SIGES, por assunto. */
export const HelpScreen: React.FC = () => {
    const { canCreate } = usePermissions();
    const { data = [], isPending, isError, refetch } = useHelpGuides();
    const { open, openingId } = useOpenHelpGuide();
    const [search, setSearch] = useState('');

    if (isError) return <EmptyState icon="error" message="Não foi possível carregar os manuais." action={{ label: 'Tentar de novo', onClick: () => void refetch() }} />;
    if (isPending) return <Loading />;

    const guides = visibleGuides(data, canCreate);
    if (!guides.length) return <EmptyState icon="menu_book" message="Nenhum manual cadastrado." />;
    const groups = groupGuides(searchGuides(guides, search));

    return (
        <div className="mx-auto max-w-3xl space-y-6 px-4 pt-4 pb-24">
            <SearchInput
                placeholder="Buscar manual"
                value={search}
                onChange={e => setSearch(e.target.value)}
                onClear={() => setSearch('')}
            />
            {Capacitor.isNativePlatform() && <OfflineGuidesCard guides={guides} toKeep={data.filter(g => g.isAvailable)} />}
            {groups.length === 0 && (
                <EmptyState
                    message={`Nenhum manual encontrado para “${search.trim()}”.`}
                    action={{ label: 'Limpar busca', onClick: () => setSearch('') }}
                />
            )}
            {groups.map(({ topic, guides: items }) => (
                <section key={topic} aria-label={topic}>
                    <h2 className="mb-2 px-1 text-label text-fg-muted">{topic}</h2>
                    <div className="divide-y divide-line overflow-hidden rounded-2xl bg-surface">
                        {items.map(guide => (
                            <ListRow
                                key={guide.id}
                                icon={topicIcon(guide.topic)}
                                title={<span className="whitespace-normal">{guide.title}</span>}
                                subtitle={guide.description && <span className="whitespace-normal">{guide.description}</span>}
                                trailing={openingId === guide.id ? 'Abrindo…' : undefined}
                                onClick={() => void open(guide)}
                            />
                        ))}
                    </div>
                </section>
            ))}
        </div>
    );
};
