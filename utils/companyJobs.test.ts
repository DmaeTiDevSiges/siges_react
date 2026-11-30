import { jobById, jobIdToSave, jobOfMember, jobOfUser, leaderJobCodes, nameWithCode } from './companyJobs';
import type { JobDirectory } from '../types';

describe('leaderJobCodes', () => {
    it('mapeia só os líderes com cargo atual', () => {
        const orders = [{ teamLeaderId: '10' }, { teamLeaderId: '11' }, {}];
        expect(leaderJobCodes(orders, dir)).toEqual({ '10': 'TEC-II' });
    });
});

describe('jobIdToSave', () => {
    it('não envia companyJobId se o campo não foi alterado', () => expect(jobIdToSave(undefined, true)).toBeUndefined());
    it('envia a escolha do admin, inclusive "Nenhum"', () => {
        expect(jobIdToSave('', true)).toBe('');
        expect(jobIdToSave('2', true)).toBe('2');
    });
    it('quem não é admin nunca envia', () => expect(jobIdToSave('2', false)).toBeUndefined());
});

const dir: JobDirectory = {
    jobs: [
        { id: '1', companyId: '1', code: 'LID', description: 'Líder', isAvailable: true },
        { id: '2', companyId: '1', code: 'TEC-II', description: 'Técnico II', isAvailable: true },
    ],
    userJobs: { '10': '2' },
};

describe('companyJobs', () => {
    it('acha o cargo pelo id e pelo usuário (id numérico ou texto)', () => {
        expect(jobById(dir, '1')?.code).toBe('LID');
        expect(jobOfUser(dir, 10)?.code).toBe('TEC-II');
        expect(jobOfUser(dir, '11')).toBeUndefined();
        expect(jobOfUser(dir, undefined)).toBeUndefined();
    });
    it('membro usa o cargo registrado, não o atual', () =>
        expect(jobOfMember(dir, { userId: 10, companyJobId: '1' })?.code).toBe('LID'));
    it('registro sem cargo fica em branco', () =>
        expect(jobOfMember(dir, { userId: 10, companyJobId: null })).toBeUndefined());
    it('membro incluído sem internet, ainda não enviado, usa o atual', () =>
        expect(jobOfMember(dir, { id: 'tmp:team:10', userId: 10 })?.code).toBe('TEC-II'));
    it('equipe de cópia antiga do aparelho (sem o campo) fica em branco', () =>
        expect(jobOfMember(dir, { id: '55', userId: 10 })).toBeUndefined());
    it('nome sem código não ganha parênteses', () => {
        expect(nameWithCode('Ana')).toBe('Ana');
        expect(nameWithCode('Ana', 'LID')).toBe('Ana (LID)');
    });
});
