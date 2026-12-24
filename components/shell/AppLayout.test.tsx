import React from 'react';
import { render } from '@testing-library/react';

let mockAllowed: string[] = [];
jest.mock('../../contexts/PermissionsContext', () => ({
    usePermissions: () => ({ canView: (k: string) => mockAllowed.includes(k) }),
}));
const mockLayout = jest.fn((_props: any) => null);
jest.mock('./Layout', () => ({ Layout: (props: any) => mockLayout(props) }));

import { AppLayout } from './AppLayout';

beforeEach(() => { mockLayout.mockClear(); });
const received = () => mockLayout.mock.calls[0][0];

it('em Gestão, entrega ao Layout só as telas permitidas', () => {
    mockAllowed = ['dashboard_orders', 'dashboard_materials'];
    const onSelect = jest.fn();
    render(<AppLayout title="" managementNav={{ activeId: 'orders', isAdminSuper: false, onSelect }}>x</AppLayout>);
    expect(received().management.items.map((i: { id: string }) => i.id)).toEqual(['orders', 'materials']);
    expect(received().management).toMatchObject({ activeId: 'orders', onSelect });
    expect(received()).not.toHaveProperty('managementNav');
});

it('fora de Gestão não há atalhos', () => {
    render(<AppLayout title="Unidades">x</AppLayout>);
    expect(received().management).toBeUndefined();
});
