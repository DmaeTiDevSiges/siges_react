const mockDeleteFile = jest.fn();
const mockMaybeSingle = jest.fn();
jest.mock('./supabase', () => {
    const chain: Record<string, unknown> = {};
    chain.select = () => chain;
    chain.eq = () => chain;
    chain.maybeSingle = () => mockMaybeSingle();
    return { supabase: { from: () => chain } };
});
jest.mock('../media/r2Service', () => ({ r2Service: { deleteFile: (...a: unknown[]) => mockDeleteFile(...a) } }));

import { maintenancePlansService } from './maintenancePlansService';

beforeEach(() => {
    mockDeleteFile.mockReset().mockResolvedValue(undefined);
    mockMaybeSingle.mockReset().mockResolvedValue({
        data: { img_file_path: 'checklist/900/40', img_files_names: ['a.jpg', 'b.jpg'] },
        error: null,
    });
    jest.spyOn(maintenancePlansService, 'upsertMaintenanceChecklistItem').mockResolvedValue({ id: 'x' } as never);
});

describe('maintenancePlansService.removeChecklistImage', () => {
    it('padrão: apaga o arquivo no R2 e tira o nome da lista', async () => {
        await maintenancePlansService.removeChecklistImage('900', '3', '40', 'a.jpg', '7');
        expect(mockDeleteFile).toHaveBeenCalledWith('checklist/900/40/a.jpg');
        expect(maintenancePlansService.upsertMaintenanceChecklistItem).toHaveBeenCalledWith('900', '3', '40', '7', { imgFilesNames: ['b.jpg'] });
    });

    it('keepStorage: tira o nome da lista sem apagar do R2 (revisão aberta)', async () => {
        await maintenancePlansService.removeChecklistImage('900', '3', '40', 'a.jpg', '7', { keepStorage: true });
        expect(mockDeleteFile).not.toHaveBeenCalled();
        expect(maintenancePlansService.upsertMaintenanceChecklistItem).toHaveBeenCalledWith('900', '3', '40', '7', { imgFilesNames: ['b.jpg'] });
    });
});
