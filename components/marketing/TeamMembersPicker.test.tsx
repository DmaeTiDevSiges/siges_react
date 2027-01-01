import React, { useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockTeam = jest.fn();
jest.mock('../../services/dataService', () => ({ dataService: { getCommunityTeam: () => mockTeam() } }));

import { TeamMembersPicker } from './TeamMembersPicker';

const person = (id: string, name: string, alwaysSees = false) => ({ id, name, avatarUrl: null, jobName: null, teamName: null, companyName: null, alwaysSees });
const onChange = jest.fn();
const Host = () => {
    const [hidden, setHidden] = useState<string[]>([]);
    return <TeamMembersPicker hiddenIds={hidden} onChange={ids => { onChange(ids); setHidden(ids); }} />;
};
const open = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><Host /></QueryClientProvider>);
const member = (name: RegExp) => screen.getByRole('checkbox', { name });

beforeEach(() => {
    jest.clearAllMocks();
    mockTeam.mockResolvedValue([person('1', 'Ana Lima'), person('2', 'Bia Reis'), person('3', 'Edu Sá', true)]);
});

it('todos começam marcados; desmarcar e marcar de novo', async () => {
    open();
    await screen.findByText('3 de 3 pessoas vão ver');
    expect(member(/Ana Lima/)).toBeChecked();
    fireEvent.click(member(/Bia Reis/));
    expect(onChange).toHaveBeenLastCalledWith(['2']);
    expect(member(/Bia Reis/)).not.toBeChecked();
    expect(screen.getByText('2 de 3 pessoas vão ver')).toBeInTheDocument();
    fireEvent.click(member(/Bia Reis/));
    expect(onChange).toHaveBeenLastCalledWith([]);
});

it('administrador sempre vê: fica marcado e não desmarca', async () => {
    open();
    await screen.findByText('3 de 3 pessoas vão ver');
    expect(member(/Edu Sá/)).toBeChecked();
    expect(member(/Edu Sá/)).toBeDisabled();
    expect(screen.getByText('Administradores sempre veem.')).toBeInTheDocument();
});

it('ninguém mais com acesso: explica', async () => {
    mockTeam.mockResolvedValue([]);
    open();
    expect(await screen.findByText('Ninguém mais da sua equipe tem acesso à Comunidade.')).toBeInTheDocument();
});

it('erro deixa tentar de novo', async () => {
    mockTeam.mockRejectedValueOnce(new Error('x'));
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Tentar de novo' }));
    await waitFor(() => expect(screen.getByText('3 de 3 pessoas vão ver')).toBeInTheDocument());
});
