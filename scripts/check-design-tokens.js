/**
 * Trava do design system: conta o que foge do guia (design-system/siges/MASTER.md)
 * e falha se algum número SUBIR em relação a scripts/design-tokens-baseline.json.
 * O legado pode ficar como está; só não pode crescer.
 *
 *   npm run lint:design                 confere
 *   npm run lint:design -- --update     grava os números atuais (depois de migrar telas)
 *
 * Fora da conta: testes e components/reports (PDF não usa os tokens da tela).
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASELINE = path.join(ROOT, 'scripts/design-tokens-baseline.json');
const FOLDERS = ['components', 'views'];

const FAMILIES = 'slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose';
const PROPERTIES = 'bg|text|border|ring|from|to|via|shadow|divide|outline|fill|stroke|decoration|accent|placeholder';

const RULES = {
    fixedColors: {
        label: 'Cores fixas (ex.: text-slate-500, bg-white, bg-[#fff])',
        hint: 'use os tokens: text-fg, text-fg-muted, bg-surface, bg-brand, border-line, text-success...',
        pattern: new RegExp(`(?<![\\w-])(?:${PROPERTIES})-(?:(?:${FAMILIES})-\\d{2,3}|white|black|\\[#[0-9a-fA-F]{3,8}\\])(?![\\w-])`, 'g'),
    },
    tinyText: {
        label: 'Texto de 10 px ou menos',
        hint: 'o menor tamanho do guia é text-caption (12 px)',
        pattern: /(?<![\w-])text-\[(?:\d|10)(?:\.\d+)?px\]/g,
    },
};

const countIn = source =>
    Object.fromEntries(Object.entries(RULES).map(([rule, { pattern }]) => [rule, (source.match(pattern) ?? []).length]));

const isChecked = file => /\.tsx$/.test(file) && !/\.test\.tsx$/.test(file)
    && FOLDERS.some(folder => file.startsWith(`${folder}/`)) && !file.startsWith('components/reports/');

const listFiles = () => FOLDERS.flatMap(folder =>
    fs.readdirSync(path.join(ROOT, folder), { recursive: true }).map(file => `${folder}/${String(file).split(path.sep).join('/')}`),
).filter(isChecked);

const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 32 * 1024 * 1024 });

/** Arquivos que pioraram desde a main, para saber onde olhar. Sem git, a lista sai vazia. */
const worsenedFiles = (perFile, rule) => {
    try {
        const base = git('merge-base', 'HEAD', 'origin/main').trim();
        const changed = new Set(`${git('diff', '--name-only', base)}${git('ls-files', '--others', '--exclude-standard')}`.split('\n'));
        return [...perFile].filter(([file]) => changed.has(file)).map(([file, counts]) => {
            let before = 0;
            try { before = countIn(git('show', `${base}:${file}`))[rule]; } catch { /* arquivo novo */ }
            return { file, extra: counts[rule] - before };
        }).filter(({ extra }) => extra > 0).sort((a, b) => b.extra - a.extra);
    } catch {
        return [];
    }
};

const main = () => {
    const perFile = new Map(listFiles().map(file => [file, countIn(fs.readFileSync(path.join(ROOT, file), 'utf8'))]));
    const totals = Object.fromEntries(Object.keys(RULES).map(rule => [rule, [...perFile.values()].reduce((sum, counts) => sum + counts[rule], 0)]));

    if (process.argv.includes('--update')) {
        fs.writeFileSync(BASELINE, `${JSON.stringify(totals, null, 2)}\n`);
        console.log('Limites gravados:', totals);
        return;
    }

    const baseline = JSON.parse(fs.readFileSync(BASELINE, 'utf8'));
    const failed = Object.keys(RULES).filter(rule => totals[rule] > baseline[rule]);
    for (const [rule, { label, hint }] of Object.entries(RULES)) {
        const isOver = failed.includes(rule);
        console.log(`${isOver ? '✖' : '✔'} ${label}: ${totals[rule]} (limite ${baseline[rule]})`);
        if (!isOver) continue;
        console.log(`  Como corrigir: ${hint}`);
        for (const { file, extra } of worsenedFiles(perFile, rule).slice(0, 15)) console.log(`  +${extra}  ${file}`);
    }
    if (failed.length) {
        console.log('\nO legado pode ficar, mas não crescer. Guia: design-system/siges/MASTER.md');
        process.exitCode = 1;
    } else if (Object.keys(RULES).some(rule => totals[rule] < baseline[rule])) {
        console.log('\nOs números caíram. Rode "npm run lint:design -- --update" para baixar o limite.');
    }
};

main();
