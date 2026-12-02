import { canBatchFileVisits } from './visitsBatchPermission';

describe('canBatchFileVisits', () => {
    it('admin super pode, sem consultar o banco', async () => {
        const isManager = jest.fn();
        await expect(canBatchFileVisits({ id: '1', isAdminSuper: true }, '9', isManager)).resolves.toBe(true);
        expect(isManager).not.toHaveBeenCalled();
    });
    it('manager do contrato pode', async () => {
        const isManager = jest.fn().mockResolvedValue(true);
        await expect(canBatchFileVisits({ id: '2' }, '9', isManager)).resolves.toBe(true);
        expect(isManager).toHaveBeenCalledWith('2', '9');
    });
    it('viewer (não manager) não pode', async () => {
        await expect(canBatchFileVisits({ id: '3' }, '9', jest.fn().mockResolvedValue(false))).resolves.toBe(false);
    });
    it('sem contrato selecionado não pode (nem consulta)', async () => {
        const isManager = jest.fn();
        await expect(canBatchFileVisits({ id: '3' }, undefined, isManager)).resolves.toBe(false);
        expect(isManager).not.toHaveBeenCalled();
    });
    it('falha na consulta nega o acesso', async () => {
        await expect(canBatchFileVisits({ id: '3' }, '9', jest.fn().mockRejectedValue(new Error('x')))).resolves.toBe(false);
    });
});
