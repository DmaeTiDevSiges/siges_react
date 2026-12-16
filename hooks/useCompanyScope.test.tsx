import { renderHook } from '@testing-library/react';

let mockUser: any = null;
jest.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: mockUser }) }));

import { useCompanyScope } from './useCompanyScope';

describe('useCompanyScope', () => {
    it('empresa 1 não é restrita', () => {
        mockUser = { companyId: '1' };
        expect(renderHook(() => useCompanyScope()).result.current).toEqual({ scopedCompanyId: null, isRestricted: false });
    });
    it('outra empresa fica restrita a ela mesma', () => {
        mockUser = { companyId: 8 };
        expect(renderHook(() => useCompanyScope()).result.current).toEqual({ scopedCompanyId: '8', isRestricted: true });
    });
    it('usuário sem empresa fica restrito a nenhuma', () => {
        mockUser = { companyId: undefined };
        expect(renderHook(() => useCompanyScope()).result.current).toEqual({ scopedCompanyId: 'none', isRestricted: true });
    });
    it('sem usuário não restringe', () => {
        mockUser = null;
        expect(renderHook(() => useCompanyScope()).result.current).toEqual({ scopedCompanyId: null, isRestricted: false });
    });
});
