/** Regras do assistente de divulgação: o que pode ir para o post e quando ele é liberado. */
import type { OrderVisitAssetView } from '../types';
import { countChars, MAX_POST_LENGTH } from './communityRules';

export type MarketingChannel = 'linkedin' | 'instagram' | 'community';

export const MARKETING_CHANNEL_LABEL: Record<MarketingChannel, string> = {
    linkedin: 'LinkedIn', instagram: 'Instagram', community: 'Comunidade do SIGES',
};

export interface MarketingChecks {
    clientAuthorized: boolean;
    teamAuthorized: boolean;
    ppeOk: boolean;
    photosSafe: boolean;
}

/** O que vai para a IA, já sem dados sensíveis. */
export interface MarketingBrief {
    channel: MarketingChannel;
    before: string;
    activities: string;
    after: string;
    result: string;
    duration: string;
    clientName: string | null;
}

const REMOVED = '[removido]';

const PLATE = '[A-Z]{3}[- ]?\\d[A-Z\\d]\\d{2}';

/**
 * CNPJ, CPF, e-mail, telefone e placa. Formatos que também são modelo de peça, norma ou faixa de
 * valores (KSB2500, NBR 5410, 1500-2000 rpm) só contam com um sinal a mais: DDD, hífen ou a palavra "placa".
 * Sem lookbehind: o Safari antigo não abre o app com ele.
 */
const PATTERNS = [
    /\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/g,
    /\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g,
    /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g,
    /\b0800[\s-]?\d{3}[\s-]?\d{4}\b/g,
    /(?:\+55\s?)?\(\d{2}\)\s?\d{4,5}[\s.-]?\d{4}\b/g,
    /(?:\+55\s?)?\b\d{2}[\s-]?9\d{4}[\s.-]?\d{4}\b/g,
    /\b\d{2}\s[2-5]\d{3}-\d{4}\b/g,
    /\b9\d{4}[\s.-]\d{4}\b/g,
    /\b3\d{3}-\d{4}\b(?!\s?(?:rpm|m³|m3|l|kg|kw|cv|hp|v|h)\b)/gi,
    new RegExp(`\\bplacas?:?\\s+${PLATE}\\b`, 'gi'),
    /\b(?!NBR|ISO|IEC)[A-Z]{3}-\d{4}\b/gi,
    /\b[A-Z]{3}-?\d[A-Z]\d{2}\b/gi,
    /\b[A-Z]{3} \d[A-Z]\d{2}\b/g,
];

interface Range { start: number; end: number }

const fold = (char: string) => char.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Texto sem acento e sem caixa, com espaços e hífens seguidos virando um espaço; `at[i]` é a posição, no original, de cada caractere. */
const foldText = (text: string) => {
    let folded = '';
    const at: number[] = [];
    let index = 0;
    for (const char of text) {
        let out = fold(char);
        if (/[\s\u2010-\u2015-]/.test(out)) out = folded.endsWith(' ') ? '' : ' ';
        folded += out;
        for (let i = 0; i < out.length; i++) at.push(index);
        index += char.length;
    }
    at.push(text.length);
    return { folded, at };
};

const foldTerm = (term: string) => foldText(term).folded.trim();

const isWordChar = (char: string | undefined) => !!char && /[\p{L}\p{N}]/u.test(char);

const findRanges = (text: string, terms: string[]): Range[] => {
    const { folded, at } = foldText(text);
    const ranges: Range[] = [];
    const add = (range: Range) => {
        if (!ranges.some(r => range.start < r.end && r.start < range.end)) ranges.push(range);
    };
    const needles = [...new Set(terms.map(foldTerm).filter(Boolean))].sort((a, b) => b.length - a.length);
    for (const needle of needles) {
        for (let i = folded.indexOf(needle); i !== -1; i = folded.indexOf(needle, i + needle.length)) {
            const end = i + needle.length;
            if (!isWordChar(folded[i - 1]) && !isWordChar(folded[end])) add({ start: at[i], end: at[end] });
        }
    }
    for (const pattern of PATTERNS) {
        for (const match of text.matchAll(pattern)) add({ start: match.index!, end: match.index! + match[0].length });
    }
    return ranges.sort((a, b) => a.start - b.start);
};

/** Troca os dados sensíveis por "[removido]". */
export function redact(text: string, terms: string[]): string {
    let out = '';
    let from = 0;
    for (const { start, end } of findRanges(text, terms)) {
        out += text.slice(from, start) + REMOVED;
        from = end;
    }
    return out + text.slice(from);
}

/** Dados sensíveis encontrados, como aparecem no texto. */
export function findSensitive(text: string, terms: string[]): string[] {
    return [...new Set(findRanges(text, terms).map(r => text.slice(r.start, r.end).trim()))];
}

/** O trecho só parece sensível pelo formato (ex.: "SKF-6205" lembra uma placa): a pessoa pode liberar. */
export function canDismiss(excerpt: string, terms: string[]): boolean {
    const { folded } = foldText(excerpt);
    return !terms.some(term => foldTerm(term) && folded.includes(foldTerm(term)));
}

/** Preenchimentos que não identificam nada; virariam bloqueio de texto comum. */
const PLACEHOLDERS = new Set(['s/n', 'n/a', 'sem serie', 'sem numero', 'sem placa', 'nao informado', 'nao identificado', 'nao se aplica']);
const isIdentifier = (term: string) => {
    const folded = foldTerm(term);
    const chars = folded.replace(/[^\p{L}\p{N}]/gu, '');
    return chars.length >= 2 && !PLACEHOLDERS.has(folded) && !/^\d{1,3}$/.test(chars);
};

/** "CORSAN - Companhia..." e "CORSAN S.A." também são citadas só como "CORSAN". */
const withShortName = (client?: string) => {
    const full = (client ?? '').trim();
    const short = full.split(/\s+[-–]\s+|\s*\(/)[0].replace(/[\s,]+(?:S\.?\/?A\.?|LTDA\.?|EIRELI|EPP|ME)$/i, '').trim();
    return [full, short];
};
/** Nos comentários a equipe costuma usar só o primeiro nome. */
const withFirstName = (person?: string) => {
    const full = (person ?? '').trim();
    return [full, full.split(/\s+/)[0]];
};
/** Setor costuma ter nome técnico ("Bombeamento"); só com número ele aponta um lugar. */
const placeOnly = (tag?: string) => (/\d/.test(tag ?? '') ? tag : '');

const getCodes = (asset: OrderVisitAssetView) => [asset.code, asset.serial, asset.orderMask, asset.ovMask];

/** Na Comunidade, código deste relatório é liberado mesmo com formato de placa ("BMB-0042"). */
export function isReleasedCode(excerpt: string, asset: OrderVisitAssetView, channel: MarketingChannel): boolean {
    return channel === 'community' && getCodes(asset).some(code => foldTerm(String(code ?? '')).includes(foldTerm(excerpt)));
}

/**
 * Identificadores deste serviço que não podem sair no post. Na Comunidade (equipe interna) só cliente e pessoas;
 * sem canal, vale a regra completa.
 */
export function getSensitiveTerms(asset: OrderVisitAssetView, allowClientName: boolean, channel?: MarketingChannel): string[] {
    const clients = [asset.clientName, asset.beforeClientName, asset.afterClientName].flatMap(withShortName);
    const places = channel === 'community' ? [] : [
        asset.beforeUnitDescription, asset.afterUnitDescription,
        ...[asset.beforeTagDescription, asset.afterTagDescription, asset.beforeTagSubDescription, asset.afterTagSubDescription].map(placeOnly),
        asset.beforeLocation, asset.afterLocation,
        ...getCodes(asset),
    ];
    const others = [...places, ...withFirstName(asset.oTeamLeaderNameShort), ...withFirstName(asset.reportedUserNameShort)];
    const clean = (list: unknown[]) => [...new Set(list.map(t => String(t ?? '').trim()).filter(isIdentifier))];
    if (!allowClientName) return clean([...clients, ...others]);
    const allowed = new Set(clean(clients).map(foldTerm));
    return clean(others).filter(term => !allowed.has(foldTerm(term)));
}

/** Linhas que abrem o post na Comunidade: onde o ativo foi atendido. Fica de fora o que citar cliente não autorizado ou pessoa. */
export function getServicePlace(asset: OrderVisitAssetView, terms: string[]): string[] {
    const position = [asset.beforeTagDescription, asset.beforeTagSubDescription, asset.beforeTagSubLocationCode]
        .map(part => part?.trim()).filter(Boolean).join(' > ');
    return [['Unidade', asset.beforeUnitDescription?.trim()], ['Setor/Posição', position]]
        .filter(([, value]) => value && findSensitive(value, terms).every(excerpt => canDismiss(excerpt, terms)))
        .map(([label, value]) => `${label}: ${value}`);
}

/** O servidor da IA aceita até 10 mil caracteres no total. */
const MAX_LONG = 2500;
const MAX_SHORT = 300;

export function buildBrief(
    asset: OrderVisitAssetView,
    input: { channel: MarketingChannel; result: string; duration: string; allowClientName: boolean },
): MarketingBrief {
    // Sem canal: a IA é um serviço externo e recebe o texto com a regra completa, também na Comunidade.
    const terms = getSensitiveTerms(asset, input.allowClientName);
    const clean = (text?: string, max = MAX_LONG) => redact((text ?? '').trim(), terms).slice(0, max);
    return {
        channel: input.channel,
        before: clean(asset.beforeComments),
        activities: clean(asset.activitiesDescription),
        after: clean(asset.afterComments),
        result: clean(input.result, MAX_SHORT),
        duration: clean(input.duration, MAX_SHORT),
        clientName: input.allowClientName ? (asset.clientName || asset.beforeClientName || null) : null,
    };
}

/** O que ainda falta para copiar o texto, baixar a imagem ou publicar na Comunidade. Vazio = liberado. */
export function getReleaseBlockers({ channel, body, beforePhotoUrl, afterPhotoUrl, checks, sensitive }: {
    channel?: MarketingChannel;
    body: string;
    beforePhotoUrl: string | null;
    afterPhotoUrl: string | null;
    checks: MarketingChecks;
    sensitive: string[];
}): string[] {
    const blockers: string[] = [];
    if (!body.trim()) blockers.push('Escreva ou gere o texto.');
    if (channel === 'community' && countChars(body) > MAX_POST_LENGTH) blockers.push('Reduza o texto para até 3.000 caracteres.');
    if (!beforePhotoUrl) blockers.push('Escolha a foto de antes.');
    if (!afterPhotoUrl) blockers.push('Escolha a foto de depois.');
    if (sensitive.length) blockers.push(`Retire do texto: ${sensitive.join(', ')}.`);
    if (!checks.clientAuthorized) blockers.push('Confirme que o cliente autorizou a divulgação.');
    if (!checks.teamAuthorized) blockers.push('Confirme que a equipe autorizou o uso da imagem.');
    if (!checks.ppeOk) blockers.push('Confirme que o EPI está correto.');
    if (!checks.photosSafe) blockers.push('Confirme que as fotos não mostram nada sensível.');
    return blockers;
}
