import { renderHook } from '@testing-library/react';
import { useOrdersView } from './useOrdersView';

beforeEach(() => localStorage.clear());

it('sem escolha salva, SS e OS abrem em Mais recentes', () => {
    const { result } = renderHook(() => useOrdersView('osdash', true));
    expect(result.current.ssSort).toBe('newest');
    expect(result.current.osSort).toBe('newest');
});

it('respeita a ordem que o usuário escolheu', () => {
    localStorage.setItem('osdash_osSort', 'urgent');
    const { result } = renderHook(() => useOrdersView('osdash', true));
    expect(result.current.osSort).toBe('urgent');
});
