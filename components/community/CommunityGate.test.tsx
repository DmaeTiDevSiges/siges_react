import React from 'react';
import { render, screen } from '@testing-library/react';

let mockPermissions = { loading: false, canView: (_key: string): boolean => true };
jest.mock('../../contexts/PermissionsContext', () => ({ usePermissions: () => mockPermissions }));

import { CommunityGate } from './CommunityGate';

const open = () => render(<CommunityGate><p>conteúdo</p></CommunityGate>);

it('com a permissão, abre', () => {
    mockPermissions = { loading: false, canView: key => key === 'community' };
    open();
    expect(screen.getByText('conteúdo')).toBeTruthy();
});

it('sem a permissão, avisa e não monta a tela', () => {
    mockPermissions = { loading: false, canView: () => false };
    open();
    expect(screen.queryByText('conteúdo')).toBeNull();
    expect(screen.getByText('Seu perfil ainda não tem acesso à Comunidade.')).toBeTruthy();
});

it('enquanto as permissões carregam, não mostra o aviso', () => {
    mockPermissions = { loading: true, canView: () => false };
    open();
    expect(screen.queryByText('conteúdo')).toBeNull();
    expect(screen.queryByText(/não tem acesso/)).toBeNull();
});
