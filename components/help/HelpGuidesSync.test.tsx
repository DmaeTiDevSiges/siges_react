import React from 'react';
import { act, render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HELP_GUIDES_FIXTURE as GUIDES } from '../../utils/helpGuides.fixture';

let mockNative = true;
jest.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => mockNative } }));
let mockNetwork = { isConnected: true, connectionType: 'wifi' };
jest.mock('../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => mockNetwork }));
let mockQuery = { data: GUIDES as typeof GUIDES | undefined, isPlaceholderData: false };
jest.mock('../../hooks/useHelpGuides', () => ({ useHelpGuides: () => mockQuery }));
const mockDownload = jest.fn((_g: unknown) => Promise.resolve(0));
jest.mock('../../services/help/helpGuideFiles', () => ({ downloadMissingGuides: (g: unknown) => mockDownload(g) }));

import { HelpGuidesSync } from './HelpGuidesSync';

const show = async () => { await act(async () => { render(<QueryClientProvider client={new QueryClient()}><HelpGuidesSync /></QueryClientProvider>); }); };

beforeEach(() => { mockNative = true; mockNetwork = { isConnected: true, connectionType: 'wifi' }; mockQuery = { data: GUIDES, isPlaceholderData: false }; mockDownload.mockClear(); });

it('no Wi-Fi baixa os manuais disponíveis', async () => {
    await show();
    expect(mockDownload).toHaveBeenCalledWith(GUIDES.filter(g => g.isAvailable));
});

it.each([
    ['nos dados móveis', () => { mockNetwork.connectionType = '4g'; }],
    ['sem internet', () => { mockNetwork.isConnected = false; }],
    ['no navegador', () => { mockNative = false; }],
    ['com a lista antiga', () => { mockQuery.isPlaceholderData = true; }],
    ['com a lista vazia', () => { mockQuery.data = []; }],
])('%s não baixa sozinho', async (_n, setup) => {
    setup();
    await show();
    expect(mockDownload).not.toHaveBeenCalled();
});
