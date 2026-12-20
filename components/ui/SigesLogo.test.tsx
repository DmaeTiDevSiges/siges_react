import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { act, render, screen } from '@testing-library/react';
import { installSeason } from '../../utils/season';
import { SigesLogo } from './SigesLogo';

const startAt = (local: string) => { jest.setSystemTime(new Date(`${local}-03:00`)); act(() => installSeason()); };
const decoration = () => screen.queryByTestId('logo-decoration');

beforeEach(() => { jest.useFakeTimers(); });
afterEach(() => { jest.useRealTimers(); });

describe('SigesLogo', () => {
    it('troca o enfeite sozinho pela data e volta ao logo normal', () => {
        startAt('2026-12-25T23:59:00');
        render(<SigesLogo className="w-14 h-14" />);
        expect(screen.getByRole('img', { name: 'Siges' })).toHaveAttribute('src', '/siges_logo.png');
        expect(decoration()).toHaveAttribute('src', '/season/logo-christmas.svg');

        act(() => { jest.advanceTimersByTime(61_000); });
        expect(decoration()).toHaveAttribute('src', '/season/logo-new-year.svg');

        act(() => { jest.advanceTimersByTime(7 * 24 * 3600 * 1000); });
        expect(decoration()).not.toBeInTheDocument();
        expect(screen.getByRole('img', { name: 'Siges' })).toBeInTheDocument();
    });

    it.each(['christmas', 'new-year'])('%s: o arquivo existe, vale offline e é usado na landing', (season) => {
        const read = (file: string) => fs.readFileSync(path.join(__dirname, '../../public', file), 'utf8');
        const url = `/season/logo-${season}.svg`;
        expect(read(url)).toContain('viewBox="0 0 500 500"');
        expect(read('sw.js')).toContain(`'${url}'`);
        expect(read('seasonal.css')).toContain(`url("${url}")`);
    });
});
