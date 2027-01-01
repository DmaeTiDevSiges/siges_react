/** Regras do assistente de divulgação: o que pode ir para o post e quando ele é liberado. */
import type { OrderVisitAssetView } from '../types';

export type MarketingChannel = 'linkedin' | 'instagram';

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

/** CPF, CNPJ, e-mail, telefone e placa (antiga e Mercosul). */
const PATTERNS = [
    /\b\d{2}\.?\d{3}\.?\d{3}\/\d{4}-?\d{2}\b/g,
    /\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g,
    /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g,
    /(?:\+55\s?)?(?:\(\d{2}\)\s?|\b\d{2}\s)?\b9?\d{4}-\d{4}\b/g,
    /\b[A-Z]{3}-?\d(?:\d|[A-Z])\d{2}\b/gi,
];

interface Range { start: number; end: number }

const fold = (char: string) => char.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Texto sem acento e sem caixa; `at[i]` é a posição, no original, de cada caractere. */
const foldText = (text: string) => {
    let folded = '';
    const at: number[] = [];
    let index = 0;
    for (const char of text) {
        const out = fold(char);
        folded += out;
        for (let i = 0; i < out.length; i++) at.push(index);
        index += char.length;
    }
    at.push(text.length);
    return { folded, at };
};

const isWordChar = (char: string | undefined) => !!char && /[\p{L}\p{N}]/u.test(char);

const findRanges = (text: string, terms: string[]): Range[] => {
    const { folded, at } = foldText(text);
    const ranges: Range[] = [];
    const add = (range: Range) => {
        if (!ranges.some(r => range.start < r.end && r.start < range.end)) ranges.push(range);
    };
    const needles = [...new Set(terms.map(t => foldText(t.trim()).folded).filter(Boolean))].sort((a, b) => b.length - a.length);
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

/** Identificadores deste serviço que não podem sair no post. */
export function getSensitiveTerms(asset: OrderVisitAssetView, allowClientName: boolean): string[] {
    const clients = [asset.clientName, asset.beforeClientName, asset.afterClientName];
    const others = [
        asset.beforeUnitDescription, asset.afterUnitDescription,
        asset.beforeTagDescription, asset.afterTagDescription,
        asset.beforeTagSubDescription, asset.afterTagSubDescription,
        asset.beforeLocation, asset.afterLocation,
        asset.code, asset.serial, asset.orderMask, asset.ovMask,
        asset.oTeamLeaderNameShort, asset.reportedUserNameShort,
    ];
    const terms = (allowClientName ? others : [...clients, ...others]).map(t => String(t ?? '').trim()).filter(Boolean);
    return [...new Set(terms)];
}

export function buildBrief(
    asset: OrderVisitAssetView,
    input: { channel: MarketingChannel; result: string; duration: string; allowClientName: boolean },
): MarketingBrief {
    const terms = getSensitiveTerms(asset, input.allowClientName);
    const clean = (text?: string) => redact((text ?? '').trim(), terms);
    return {
        channel: input.channel,
        before: clean(asset.beforeComments),
        activities: clean(asset.activitiesDescription),
        after: clean(asset.afterComments),
        result: clean(input.result),
        duration: clean(input.duration),
        clientName: input.allowClientName ? (asset.clientName || asset.beforeClientName || null) : null,
    };
}

/** O que ainda falta para copiar o texto e baixar a imagem. Vazio = liberado. */
export function getReleaseBlockers({ body, beforePhotoUrl, afterPhotoUrl, checks, sensitive }: {
    body: string;
    beforePhotoUrl: string | null;
    afterPhotoUrl: string | null;
    checks: MarketingChecks;
    sensitive: string[];
}): string[] {
    const blockers: string[] = [];
    if (!body.trim()) blockers.push('Escreva ou gere o texto.');
    if (!beforePhotoUrl) blockers.push('Escolha a foto de antes.');
    if (!afterPhotoUrl) blockers.push('Escolha a foto de depois.');
    if (sensitive.length) blockers.push(`Retire do texto: ${sensitive.join(', ')}.`);
    if (!checks.clientAuthorized) blockers.push('Confirme que o cliente autorizou a divulgação.');
    if (!checks.teamAuthorized) blockers.push('Confirme que a equipe autorizou o uso da imagem.');
    if (!checks.ppeOk) blockers.push('Confirme que o EPI está correto.');
    if (!checks.photosSafe) blockers.push('Confirme que as fotos não mostram nada sensível.');
    return blockers;
}
