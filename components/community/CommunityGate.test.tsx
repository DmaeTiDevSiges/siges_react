import React from 'react';
import { render, screen } from '@testing-library/react';

let mockPermissions = { loading: false, canView: (_key: string): boolean => true };
jest.mock('../../contexts/PermissionsContext', () => ({ usePermissions: () => mockPermissions }));

import { CommunityGate } from './CommunityGate';

const onDenied = jest.fn();
const open = () => render(<CommunityGate onDenied={onDenied}><p>conteúdo</p></CommunityGate>);

beforeEach(() => onDenied.mockClear());

it('com a permissão, abre', () => {
    mockPermissions = { loading: false, canView: key => key === 'community' };
    open();
    expect(screen.getByText('conteúdo')).toBeTruthy();
    expect(onDenied).not.toHaveBeenCalled();
});

it('sem a permissão, não monta a tela e devolve a pessoa', () => {
    mockPermissions = { loading: false, canView: () => false };
    open();
    expect(screen.queryByText('conteúdo')).toBeNull();
    expect(onDenied).toHaveBeenCalledTimes(1);
});

it('enquanto as permissões carregam, espera', () => {
    mockPermissions = { loading: true, canView: () => false };
    open();
    expect(screen.queryByText('conteúdo')).toBeNull();
    expect(onDenied).not.toHaveBeenCalled();
});
