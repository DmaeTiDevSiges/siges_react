import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockUser: any = { id: '7', isAvailable: true };
const mockVisit: any = { id: '5', oId: '1', ovMask: '1216.1.2026.01', ovStatusId: 1, ovTeamLeadId: '7', ovProcessingId: 1 };

jest.mock('../../services/dataService', () => ({
    dataService: new Proxy({} as Record<string, unknown>, {
        get: (_t, name: string) => {
            if (/^subscribe/.test(name)) return () => ({ unsubscribe: () => undefined });
            if (name === 'getActiveOrderVisit') return async () => mockVisit;
            if (name === 'getCurrentUser') return async () => mockUser;
            if (name === 'getVisitSetupConfirmation') return async () => ({ confirmedAt: '2026-12-26T08:00:00', confirmedBy: '7' });
            if (/Url$/.test(name)) return () => '';
            if (/^(getContractById|getParentOrder|getOrderById)$/.test(name)) return async () => null;
            return async () => [];
        },
    }),
}));
jest.mock('../../contexts/PermissionsContext', () => ({
    usePermissions: () => ({ canView: () => true, canDelete: () => true, canCreate: () => true, canEdit: () => true, loading: false }),
}));
jest.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: mockUser }), useOptionalAuth: () => ({ currentUser: mockUser }) }));
jest.mock('../../services/offline/offlineAutoSync', () => ({ prefetchVisitOffline: jest.fn(), runOfflineAutoSync: jest.fn() }));

jest.mock('@react-pdf/renderer', () => ({ pdf: jest.fn(), StyleSheet: { create: (x: unknown) => x }, Font: { register: jest.fn(), registerHyphenationCallback: jest.fn() }, Document: () => null, Page: () => null, View: () => null, Text: () => null, Image: () => null, Svg: () => null, Path: () => null, Link: () => null }));
import { NetworkContext } from '../../contexts/NetworkContext';
import { OrderVisitPage } from './OrderVisitScreen';
import { OrderRequestView } from '../OrderRequest/OrderRequestView';

const wrap = (ui: React.ReactElement) =>
    render(<NetworkContext.Provider value={{ isConnected: true } as never}><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider></NetworkContext.Provider>);

beforeEach(() => {
    window.matchMedia = (() => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined })) as never;
    Object.assign(mockUser, { id: '7', isAdminSuper: false }); });

describe('botão Encerrar visita', () => {
    const open = async () => {
        wrap(<OrderVisitPage visitId="5" onBack={jest.fn()} />);
        await screen.findByText(/Assinaturas Digitais/i);
    };
    it('aparece para o líder', async () => {
        await open();
        await waitFor(() => expect(screen.queryByRole('button', { name: /encerrar visita/i })).not.toBeNull());
    });
    it('não aparece para quem não é o líder', async () => {
        mockUser.id = '9';
        await open();
        expect(screen.queryByRole('button', { name: /encerrar visita/i })).toBeNull();
    });
    it('aparece para o administrador geral', async () => {
        Object.assign(mockUser, { id: '9', isAdminSuper: true });
        await open();
        await waitFor(() => expect(screen.queryByRole('button', { name: /encerrar visita/i })).not.toBeNull());
    });
});

describe('botão Iniciar visita', () => {
    const open = async (statusId: number) => {
        const order: any = { id: '1', orderMask: '1216.1.2026', parentId: '0', teamLeaderId: '7', statusId, requestedServices: 'Trocar o selo' };
        wrap(<OrderRequestView order={order} currentUser={mockUser} onBack={jest.fn()} onStartVisit={jest.fn()} />);
        await screen.findByText('Trocar o selo');
    };
    it('aparece em OS autorizada', async () => {
        await open(3);
        expect(screen.queryByRole('button', { name: /iniciar visita/i })).not.toBeNull();
    });
    it.each([7, 8])('não aparece em OS na situação %s', async (statusId) => {
        await open(statusId);
        expect(screen.queryByRole('button', { name: /iniciar visita/i })).toBeNull();
    });
});
