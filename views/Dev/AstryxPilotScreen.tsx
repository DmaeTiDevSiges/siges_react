import React, { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Theme } from '@astryxdesign/core/theme';
import { Button, Card, Heading, Item, Badge, Stack, Text, Skeleton } from '@astryxdesign/core';
import { neutralTheme } from '@astryxdesign/theme-neutral/built';
// CSS do Astryx entra só neste módulo (carregado sob demanda). Sem reset.css: o Tailwind já tem o preflight.
import '@astryxdesign/theme-neutral/fonts.css';
import '@astryxdesign/core/astryx.css';
import '@astryxdesign/theme-neutral/theme.css';
import { registerBackHandler } from '../../utils/backButton';
import { dataService } from '../../services/dataService';

/**
 * Piloto do Astryx (design system open source da Meta) — docs/PLANO_ASTRYX_ESTILO.md.
 * Lista de departamentos com dados reais, só leitura. Abre por cima do Perfil quando
 * VITE_FEATURE_UI_ASTRYX=true e o usuário é super admin. Não altera nenhuma tela existente.
 */
export const AstryxPilotScreen: React.FC<{ onClose: () => void; isDarkMode: boolean }> = ({ onClose, isDarkMode }) => {
    useEffect(() => registerBackHandler(() => { onClose(); }), [onClose]);

    const { data, isLoading, error } = useQuery({
        queryKey: ['departments', 'astryx-pilot'],
        queryFn: () => dataService.getDepartments(),
    });

    return (
        <Theme theme={neutralTheme} mode={isDarkMode ? 'dark' : 'light'}>
            <div className="fixed inset-0 z-[60] overflow-y-auto screen-safe" style={{ background: 'var(--color-background-page, canvas)' }}>
                <Stack padding={4} gap={4}>
                    <Stack direction="horizontal" align="center" justify="between">
                        <Heading level={1}>Departamentos</Heading>
                        <Button label="Fechar" variant="secondary" onClick={onClose} />
                    </Stack>
                    <Text>Piloto do visual Astryx (Meta). Dados reais, somente leitura.</Text>
                    <Card>
                        {isLoading && <Skeleton />}
                        {error && <Text>Não foi possível carregar os departamentos.</Text>}
                        {data?.map(d => (
                            <Item
                                key={d.id}
                                label={d.name}
                                description={d.code}
                                endContent={<Badge label={d.status === 'active' ? 'Ativo' : 'Inativo'} variant={d.status === 'active' ? 'success' : 'neutral'} />}
                            />
                        ))}
                    </Card>
                </Stack>
            </div>
        </Theme>
    );
};
