import React from 'react';
import * as fs from 'fs';
import * as path from 'path';
import { act, render, screen } from '@testing-library/react';

import { UiVersionProvider, useUiVersion } from './UiVersionContext';

let api: ReturnType<typeof useUiVersion>;
const Probe = () => {
    api = useUiVersion();
    return <div data-testid="probe">{`${api.isV2}|${api.hideValues}`}</div>;
};
const mount = () => render(<UiVersionProvider><Probe /></UiVersionProvider>);
const state = () => screen.getByTestId('probe').textContent;

beforeEach(() => localStorage.clear());

describe('UiVersionContext — o estilo Novo é o único', () => {
    it('abre no Novo sem escolha guardada', () => {
        mount();
        expect(state()).toBe('true|false');
    });

    it('quem tinha escolhido o Atual neste aparelho também abre no Novo', () => {
        localStorage.setItem('app_ui_version', 'v1');
        mount();
        expect(state()).toBe('true|false');
    });

    it('não oferece como trocar de estilo', () => {
        mount();
        expect(Object.keys(api).sort()).toEqual(['hideValues', 'isV2', 'toggleHideValues']);
    });

    it('a classe do Novo já vem na página, antes de o app carregar (inclusive na tela de entrada)', () => {
        const html = fs.readFileSync(path.join(process.cwd(), 'index.html'), 'utf8');
        expect(html).toMatch(/<html[^>]*class="ui-v2"/);
    });

    it('"Ocultar valores" continua guardado no aparelho', () => {
        mount();
        act(() => api.toggleHideValues());
        expect(state()).toBe('true|true');
        expect(localStorage.getItem('app_hide_values')).toBe('true');
    });
});
