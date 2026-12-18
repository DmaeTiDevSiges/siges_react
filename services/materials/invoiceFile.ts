import { usersService } from '../users/usersService';
import { uploadFile } from '../media/r2Service';

/** Envia o arquivo de uma nota para `materials/invoices/<empresa>/[subpasta/]` e devolve o caminho. */
export const uploadInvoiceFile = async (file: File, subfolder?: 'services'): Promise<string> => {
    const user = await usersService.getCurrentUser();
    const safeName = file.name.replace(/[^\w.-]+/g, '_');
    const filePath = `materials/invoices/${user?.companyId || '0'}/${subfolder ? `${subfolder}/` : ''}${Date.now()}_${safeName}`;
    await uploadFile(file, filePath);
    return filePath;
};
