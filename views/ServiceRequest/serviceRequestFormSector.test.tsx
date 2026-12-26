import React from 'react';
import { render, screen } from '@testing-library/react';

jest.mock('../../services/dataService', () => ({
    dataService: { getClients: async () => [], getOrderTypes: async () => [], getPriorities: async () => [], getCurrentUser: async () => null },
}));
jest.mock('@capacitor/camera', () => ({ Camera: {}, CameraResultType: {}, CameraSource: {} }));
jest.mock('../../components/serviceRequests/DuplicateServiceRequestWarning', () => ({ DuplicateServiceRequestWarning: () => null }));
jest.mock('../../components/ai/AINaturalLanguageForm', () => ({ AINaturalLanguageForm: () => null }));
jest.mock('../../components/ui/ImageEditorModal', () => ({ ImageEditorModal: () => null }));
jest.mock('../../components/ui/PhotoViewer', () => ({ PhotoViewer: () => null }));
jest.mock('../../components/ui/OptimizedImage', () => ({ OptimizedImage: () => null }));

import { ServiceRequestForm } from './ServiceRequestForm';

it('Nova SS marca o setor como obrigatório, igual a cliente e unidade', async () => {
    render(<ServiceRequestForm onBack={() => undefined} />);
    const marked = async (label: string) => (await screen.findByText(label)).textContent?.includes('*')
        || (screen.getByText(label).parentElement?.textContent ?? '').includes('*');
    expect(await marked('Unidade')).toBe(true);
    expect(await marked('Setor > Posição')).toBe(true);
});
