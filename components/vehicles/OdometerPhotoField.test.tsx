import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { OdometerPhotoField } from './OdometerPhotoField';
import { odometerReadingService } from '../../services/ai/odometerReadingService';

jest.mock('../../services/dataService', () => ({
    dataService: { uploadVehicleOdometerPhoto: jest.fn(async () => ({ path: 'p', filename: 'a.webp' })) },
}));
jest.mock('../../services/ai/odometerReadingService', () => ({ odometerReadingService: { readOdometer: jest.fn() } }));
jest.mock('@capacitor/camera', () => ({
    Camera: { getPhoto: jest.fn(async () => ({ webPath: 'blob:x', format: 'jpeg' })) },
    CameraResultType: { Uri: 'uri' },
    CameraSource: { Camera: 'CAMERA' },
}));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
jest.mock('../ui/ImageUploadSheet', () => ({
    ImageUploadSheet: (p: { onTakeCamera: () => void }) => <button onClick={p.onTakeCamera}>Câmera</button>,
}));
jest.mock('../../services/media/imageUtils', () => ({ getPublicImageUrl: (p: string, n: string) => `https://r2/${p}/${n}` }));

describe('OdometerPhotoField', () => {
    it('sem foto e editável: oferece anexar', () => {
        render(<OdometerPhotoField visitVehicleId="1" type="initial" isEditable />);
        expect(screen.getByRole('button', { name: 'Anexar foto do odômetro inicial' })).toBeTruthy();
    });

    it('sem foto e somente leitura: não mostra nada', () => {
        const { container } = render(<OdometerPhotoField visitVehicleId="1" type="final" />);
        expect(container.innerHTML).toBe('');
    });

    it('com foto somente leitura: amplia, sem trocar nem excluir', () => {
        render(<OdometerPhotoField visitVehicleId="1" type="final" path="p" name="a.webp" />);
        expect(screen.getByAltText('Odômetro final').getAttribute('src')).toBe('https://r2/p/a.webp');
        expect(screen.queryByRole('button', { name: /Excluir|Trocar/ })).toBeNull();
    });
});

describe('OdometerPhotoField - leitura do Km', () => {
    const read = odometerReadingService.readOdometer as jest.Mock;
    beforeEach(() => {
        global.fetch = jest.fn(async () => ({ blob: async () => new Blob(['x'], { type: 'image/jpeg' }) })) as any;
    });
    const fotografar = (currentKm: number | null, onUseKm: jest.Mock) => {
        render(<OdometerPhotoField visitVehicleId="1" type="initial" isEditable currentKm={currentKm} onUseKm={onUseKm} />);
        fireEvent.click(screen.getByRole('button', { name: 'Anexar foto do odômetro inicial' }));
        fireEvent.click(screen.getByRole('button', { name: 'Câmera' }));
    };

    it('sugere o Km lido e só aplica quando o técnico aceita', async () => {
        read.mockResolvedValue(45210);
        const onUseKm = jest.fn();
        fotografar(null, onUseKm);
        const usar = await screen.findByRole('button', { name: 'Usar' });
        expect(onUseKm).not.toHaveBeenCalled();
        fireEvent.click(usar);
        expect(onUseKm).toHaveBeenCalledWith(45210);
    });

    it('avisa quando diverge do informado', async () => {
        read.mockResolvedValue(45210);
        fotografar(45000, jest.fn());
        expect(await screen.findByText(/diferente do informado/)).toBeTruthy();
    });

    it('0 conta como campo vazio', async () => {
        read.mockResolvedValue(45210);
        fotografar(0, jest.fn());
        expect(await screen.findByText(/Confira na imagem/)).toBeTruthy();
        expect(screen.queryByText(/diferente do informado/)).toBeNull();
    });

    it('falha na leitura pede preenchimento manual', async () => {
        read.mockRejectedValue(new Error('cota'));
        jest.spyOn(console, 'warn').mockImplementation(() => undefined);
        fotografar(null, jest.fn());
        await waitFor(() => expect(screen.getByText(/Informe manualmente/)).toBeTruthy());
    });
});
