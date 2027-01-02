import { readFileSync } from 'fs';
import { join } from 'path';

const source = readFileSync(join(__dirname, '../../public/sw.js'), 'utf8');
const body = /function isHashedAsset\(url\) \{[\s\S]*?\n\}/.exec(source.replace(/\r\n/g, '\n'))![0];
const isHashedAsset = new Function(`${body}; return isHashedAsset;`)() as (url: { pathname: string }) => boolean;

it('guarda para sempre só arquivos com hash no nome', () => {
    expect(isHashedAsset({ pathname: '/assets/material-symbols-subset-CyhfL6hf.woff2' })).toBe(true);
    expect(isHashedAsset({ pathname: '/assets/index-B2gh0nEt.css' })).toBe(true);
    expect(isHashedAsset({ pathname: '/assets/fonts/material-symbols-subset.woff2' })).toBe(false);
    expect(isHashedAsset({ pathname: '/siges_logo.png' })).toBe(false);
});
