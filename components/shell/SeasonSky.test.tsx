import React from 'react';
import { render, screen } from '@testing-library/react';
import { SeasonSky } from './SeasonSky';

it('neve: cada floco tem o próprio caminho, com todos os pontos usados no index.css', () => {
    render(<SeasonSky season="christmas" />);
    const flakes = [...screen.getByTestId('season-sky-christmas').children] as HTMLElement[];
    const paths = flakes.map(f => [1, 2, 3, 4, 5].map(i => f.style.getPropertyValue(`--x${i}`)));
    paths.flat().forEach(point => expect(point).toMatch(/^calc\(-?[\d.]+vw \+ -?\d+px\)$/));
    expect(new Set(paths.map(p => p.join())).size).toBe(flakes.length);
});
