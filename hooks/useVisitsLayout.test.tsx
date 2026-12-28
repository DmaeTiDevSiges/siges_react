import { act, renderHook } from '@testing-library/react';
import { useVisitsLayout } from './useVisitsLayout';

const setWide = (matches: boolean) => {
    window.matchMedia = ((media: string) => ({ matches, media, addEventListener: () => {}, removeEventListener: () => {} })) as never;
};
beforeEach(() => localStorage.clear());
afterEach(() => { delete (window as any).matchMedia; });

it('computador: abre em cartões, alterna e guarda a escolha', () => {
    setWide(true);
    const { result } = renderHook(() => useVisitsLayout());
    expect(result.current).toMatchObject({ canUseList: true, isList: false });
    act(() => result.current.toggleLayout());
    expect(result.current.isList).toBe(true);
    expect(renderHook(() => useVisitsLayout()).result.current.isList).toBe(true);
});

it('celular: sempre cartões, mesmo com a lista guardada, sem perder a escolha', () => {
    localStorage.setItem('visitsdash_layout', 'list');
    setWide(false);
    expect(renderHook(() => useVisitsLayout()).result.current).toMatchObject({ canUseList: false, isList: false });
    expect(localStorage.getItem('visitsdash_layout')).toBe('list');
});
