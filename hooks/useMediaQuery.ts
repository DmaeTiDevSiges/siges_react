import { useState, useEffect } from 'react';

export function useMediaQuery(query: string): boolean {
    const [matches, setMatches] = useState(() => {
        if (typeof window !== 'undefined') {
            return window.matchMedia?.(query).matches ?? false;
        }
        return false;
    });

    useEffect(() => {
        const mediaQuery = window.matchMedia?.(query);
        if (!mediaQuery) return;
        const handler = (e: MediaQueryListEvent) => setMatches(e.matches);

        setMatches(mediaQuery.matches);
        mediaQuery.addEventListener('change', handler);
        return () => mediaQuery.removeEventListener('change', handler);
    }, [query]);

    return matches;
}
