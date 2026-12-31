#!/usr/bin/env python3
"""Gera a fonte de ícones reduzida que o app usa (assets/fonts/material-symbols-subset.woff2).

Entram os ícones cujo nome aparece no código ou nos SQLs de dev/supabase (há ícones gravados
no banco: avisos, dicas, status, rotas...), mais os de assets/fonts/icons-extra.txt.

Uso:  pip install fonttools brotli   (uma vez)
      npm run icons:subset
"""
import json
import re
import subprocess
from pathlib import Path

from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
FONTS = ROOT / 'assets/fonts'
SOURCE = FONTS / 'material-symbols-outlined.woff2'
TARGET = FONTS / 'material-symbols-subset.woff2'
NAMES = FONTS / 'icon-names.json'
EXTRA = FONTS / 'icons-extra.txt'
SKIP = ('docs/', 'workers/', 'dist', 'android/', 'ios/', 'release/', '.claude/')
WORD = re.compile(r'(?<![A-Za-z0-9_])[a-z0-9_]+(?![A-Za-z0-9_])')


def words_in_project():
    files = subprocess.run(
        ['git', 'ls-files', '-co', '--exclude-standard', '--', '*.ts', '*.tsx', '*.js', '*.css', '*.html', '*.sql'],
        cwd=ROOT, capture_output=True, text=True, check=True).stdout.splitlines()
    words = set()
    for name in files:
        path = ROOT / name
        if not name.startswith(SKIP) and path.is_file():
            words.update(WORD.findall(path.read_text(encoding='utf-8', errors='ignore')))
    if EXTRA.exists():
        words.update(line.strip() for line in EXTRA.read_text(encoding='utf-8').splitlines()
                     if line.strip() and not line.startswith('#'))
    return words


def subtables(font, lookup_type):
    for lookup in font['GSUB'].table.LookupList.Lookup:
        for sub in lookup.SubTable:
            sub = getattr(sub, 'ExtSubTable', sub)
            if sub.LookupType == lookup_type:
                yield sub


def main():
    font = TTFont(SOURCE)
    # "A" e "a" são o mesmo glifo: os nomes são sempre lidos em minúsculas.
    char_of = {glyph: chr(code).lower() for code, glyph in font.getBestCmap().items() if code < 128}
    used = words_in_project()
    icons, included, excluded = set(), set(), set()
    for sub in subtables(font, 4):
        for first, ligatures in list(sub.ligatures.items()):
            kept = []
            for lig in ligatures:
                name = ''.join(char_of[g] for g in [first, *lig.Component])
                if name in used:
                    kept.append(lig)
                    included.add(name)
                    icons.add(lig.LigGlyph)
                else:
                    excluded.add(name)
            if kept:
                sub.ligatures[first] = kept
            else:
                del sub.ligatures[first]
    # Versão preenchida (FILL 1) de cada ícone mantido.
    filled = {sub.mapping[g] for sub in subtables(font, 1) for g in icons if g in sub.mapping}

    options = Options()
    options.flavor = 'woff2'
    options.layout_features = ['*']
    options.layout_closure = False
    subsetter = Subsetter(options)
    subsetter.populate(glyphs=icons | filled, unicodes=range(32, 127))
    subsetter.subset(font)
    font.flavor = 'woff2'
    font.save(TARGET)
    NAMES.write_text(json.dumps({'included': sorted(included), 'excluded': sorted(excluded - included)}, indent=0) + '\n',
                     encoding='utf-8')
    print(f'{len(included)} ícones: {SOURCE.stat().st_size // 1024} KB -> {TARGET.stat().st_size // 1024} KB')


if __name__ == '__main__':
    main()
