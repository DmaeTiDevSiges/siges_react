import React, { useState } from 'react';
import { EmptyState } from '../../components/ui/EmptyState';
import { ListRow } from '../../components/ui/ListRow';
import { SearchInput } from '../../components/ui/SearchInput';
import { usePermissions } from '../../contexts/PermissionsContext';
import { useOpenHelpGuide } from '../../hooks/useOpenHelpGuide';
import { groupGuides, searchGuides, visibleGuides } from '../../utils/helpGuides';

/** Manuais de uso do SIGES, por assunto (Perfil → Ajuda). */
export const HelpScreen: React.FC = () => {
    const { canCreate } = usePermissions();
    const { open, openingId } = useOpenHelpGuide();
    const [search, setSearch] = useState('');
    const groups = groupGuides(searchGuides(visibleGuides(canCreate), search));

    return (
        <div className="mx-auto max-w-3xl space-y-6 px-4 pt-4 pb-24">
            <SearchInput
                placeholder="Buscar manual"
                value={search}
                onChange={e => setSearch(e.target.value)}
                onClear={() => setSearch('')}
            />
            {groups.length === 0 && (
                <EmptyState
                    message={`Nenhum manual encontrado para “${search.trim()}”.`}
                    action={{ label: 'Limpar busca', onClick: () => setSearch('') }}
                />
            )}
            {groups.map(({ topic, guides }) => (
                <section key={topic} aria-label={topic}>
                    <h2 className="mb-2 px-1 text-label text-fg-muted">{topic}</h2>
                    <div className="divide-y divide-line overflow-hidden rounded-2xl bg-surface">
                        {guides.map(guide => (
                            <ListRow
                                key={guide.id}
                                icon={guide.icon}
                                title={<span className="whitespace-normal">{guide.title}</span>}
                                subtitle={<span className="whitespace-normal">{guide.description}</span>}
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
