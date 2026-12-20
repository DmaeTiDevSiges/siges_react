// Ícones instalados (Android e desktop) com o enfeite de fim de ano.
// Os ícones instalados não trocam pela data: cada troca exige publicar uma versão nova.
//
//   node scripts/season-icons.mjs generate          # (re)gera resources/icons/<tema>/ a partir de resources/icons/normal/
//   node scripts/season-icons.mjs apply christmas   # põe o conjunto no projeto: christmas | new-year | normal
//
// O enfeite é o mesmo da web (public/season/logo-<tema>.svg), encaixado na engrenagem de cada ícone.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const RES = path.join(ROOT, 'android/app/src/main/res');
const SETS = path.join(ROOT, 'resources/icons');
const SEASONS = ['christmas', 'new-year'];
const DENSITIES = ['ldpi', 'mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi'];
const ANDROID_FILES = ['ic_launcher.png', 'ic_launcher_round.png', 'ic_launcher_foreground.png'];
const DESKTOP = 'desktop.png';
/** Engrenagem no siges_logo.png (500x500), a mesma área dos SVGs de enfeite. */
const LOGO_GEAR = { x: 92, y: 93, size: 314 };

/** Arquivos de um conjunto: caminho relativo no conjunto → caminho no projeto. */
const files = () => [
    ...DENSITIES.flatMap((d) => ANDROID_FILES.map((f) => [`android/mipmap-${d}/${f}`, path.join(RES, `mipmap-${d}`, f)])),
    [DESKTOP, path.join(SETS, '..', 'desktop-icon.png')],
];

/** Caixa da engrenagem: pixels opacos que não são brancos. */
const gearBox = async (file) => {
    const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    let x0 = info.width, y0 = info.height, x1 = -1, y1 = -1;
    for (let y = 0; y < info.height; y++) {
        for (let x = 0; x < info.width; x++) {
            const i = (y * info.width + x) * 4;
            if (data[i + 3] > 128 && data[i] + data[i + 1] + data[i + 2] < 600) {
                x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
            }
        }
    }
    return { x0, y0, size: Math.max(x1 - x0, y1 - y0) + 1, width: info.width, height: info.height };
};

const decorate = async (source, season, target) => {
    const box = await gearBox(source);
    const scale = box.size / LOGO_GEAR.size;
    const side = Math.round(500 * scale);
    const left = Math.round(box.x0 - LOGO_GEAR.x * scale);
    const top = Math.round(box.y0 - LOGO_GEAR.y * scale);
    const svg = fs.readFileSync(path.join(ROOT, `public/season/logo-${season}.svg`));
    // Renderiza o enfeite no tamanho final e recorta o que sair da tela do ícone.
    const overlay = await sharp(svg, { density: Math.max(72, 72 * scale * 2) }).resize(side, side).png().toBuffer();
    const crop = {
        left: Math.max(0, -left), top: Math.max(0, -top),
        width: Math.min(side, box.width - left) - Math.max(0, -left),
        height: Math.min(side, box.height - top) - Math.max(0, -top),
    };
    const piece = await sharp(overlay).extract(crop).toBuffer();
    fs.mkdirSync(path.dirname(target), { recursive: true });
    await sharp(source).composite([{ input: piece, left: Math.max(0, left), top: Math.max(0, top) }]).png().toFile(target);
};

const [command, season] = process.argv.slice(2);
if (command === 'generate') {
    for (const s of SEASONS) {
        for (const [rel] of files()) await decorate(path.join(SETS, 'normal', rel), s, path.join(SETS, s, rel));
    }
    console.log(`Gerado: ${SEASONS.map((s) => `resources/icons/${s}`).join(', ')}`);
} else if (command === 'apply' && ['normal', ...SEASONS].includes(season)) {
    for (const [rel, dest] of files()) fs.copyFileSync(path.join(SETS, season, rel), dest);
    console.log(`Ícones "${season}" aplicados no Android e no desktop. Gere e publique uma versão nova para chegar aos aparelhos.`);
} else {
    console.error('Uso: node scripts/season-icons.mjs generate | apply <christmas|new-year|normal>');
    process.exit(1);
}
