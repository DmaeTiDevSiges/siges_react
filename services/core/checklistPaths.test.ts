import { checklistFolderOwner } from './checklistPaths';

const current = { companyId: '3', assetId: '20' };

describe('checklistFolderOwner', () => {
    it('item com fotos continua na pasta delas, mesmo com o ativo trocado', () => {
        expect(checklistFolderOwner('companies/3/assets/10', ['a.webp'], current)).toEqual({ companyId: '3', assetId: '10' });
    });

    it('sem fotos, sem pasta ou pasta antiga usa o ativo atual', () => {
        expect(checklistFolderOwner('companies/3/assets/10', [], current)).toBe(current);
        expect(checklistFolderOwner(null, ['a.webp'], current)).toBe(current);
        expect(checklistFolderOwner('checklist/1/2', ['a.webp'], current)).toBe(current);
    });
});
