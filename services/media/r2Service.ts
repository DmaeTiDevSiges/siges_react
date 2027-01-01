/**
 * r2Service.ts
 * Serviço para upload e gerenciamento de arquivos no Cloudflare R2
 */

import { supabase } from '../core/supabase';
import { compressAndGenerateVariants, CompressionOptions } from './imageCompressionService';
import { addVariantToPath } from './imageUtils';

// Todo acesso ao bucket passa pelo Worker workers/r2-files (Cloudflare), que usa
// binding direto ao R2 e valida o login do Supabase. NENHUMA chave S3 fica no app:
// o Vite embute no JavaScript público toda variável VITE_* lida pelo código, então
// não volte a ler VITE_R2_ACCESS_KEY_ID / VITE_R2_SECRET_ACCESS_KEY aqui.
const WORKER_URL = (import.meta.env.VITE_R2_WORKER_URL || '').replace(/\/+$/, '');

const requireWorker = (): void => {
    if (!WORKER_URL) throw new Error('Armazenamento de arquivos não configurado (VITE_R2_WORKER_URL).');
};

const encodeKey = (key: string) =>
    key.replace(/^\/+/, '').split('/').map(encodeURIComponent).join('/');

const getAccessToken = async (): Promise<string> => {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) throw new Error('Sessão expirada. Entre novamente para enviar arquivos.');
    return token;
};

const workerError = async (response: Response, action: string): Promise<Error> => {
    let detail = `HTTP ${response.status}`;
    try {
        const body = await response.json();
        if (body?.error) detail = body.error;
    } catch { }
    return new Error(`Falha ao ${action}: ${detail}`);
};

/** Upload via Worker com progresso (fetch não informa progresso de upload). */
const workerUpload = async (
    path: string,
    body: File | Blob | Uint8Array,
    contentType: string,
    contentEncoding: string | undefined,
    onProgress?: (progress: number) => void,
    route: 'objects' | 'private' = 'objects'
): Promise<void> => {
    const token = await getAccessToken();
    await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('PUT', `${WORKER_URL}/${route}/${encodeKey(path)}`);
        xhr.setRequestHeader('Authorization', `Bearer ${token}`);
        xhr.setRequestHeader('Content-Type', contentType || 'application/octet-stream');
        if (contentEncoding) xhr.setRequestHeader('X-File-Encoding', contentEncoding);
        xhr.upload.onprogress = (event) => {
            if (onProgress && event.lengthComputable && event.total > 0) {
                onProgress(Math.round((event.loaded * 100) / event.total));
            }
        };
        xhr.onload = () => {
            if (xhr.status >= 200 && xhr.status < 300) return resolve();
            let detail = `HTTP ${xhr.status}`;
            try { detail = JSON.parse(xhr.responseText)?.error || detail; } catch { }
            reject(new Error(detail));
        };
        xhr.onerror = () => reject(new Error('Falha de rede no upload'));
        xhr.ontimeout = () => reject(new Error('Tempo esgotado no upload'));
        // 5 min + 1 min a cada 5 MB: arquivo grande em rede móvel não estoura no meio.
        const size = body instanceof Uint8Array ? body.byteLength : body.size;
        xhr.timeout = 5 * 60_000 + Math.ceil(size / (5 * 1024 * 1024)) * 60_000;
        xhr.send(body instanceof Uint8Array ? new Blob([body]) : body);
    });
};

const workerRequest = async (method: 'GET' | 'DELETE' | 'POST', route: string, body?: unknown): Promise<Response> => {
    const token = await getAccessToken();
    return fetch(`${WORKER_URL}${route}`, {
        method,
        headers: {
            Authorization: `Bearer ${token}`,
            ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
    });
};

export interface UploadResult {
    path: string;
    publicUrl: string;
}

// PDF fica de fora: já é compactado internamente (gzip quase não reduz) e um PDF grande
// virava 2 cópias inteiras na memória + segundos de CPU antes do envio começar.
const COMPRESSIBLE_TYPES = new Set([
    'application/json',
    'application/xml',
]);
/** Acima disso não compacta: o ganho não compensa memória/tempo no aparelho. */
const MAX_COMPRESS_BYTES = 8 * 1024 * 1024;

/**
 * Tamanho máximo de upload (bytes): limite do Worker (MAX_UPLOAD_MB no
 * wrangler.toml, espelhado em VITE_R2_MAX_UPLOAD_MB; padrão 25).
 */
export const getMaxUploadBytes = (): number =>
    Number(import.meta.env.VITE_R2_MAX_UPLOAD_MB || '25') * 1024 * 1024;

export const maybeCompress = async (
    file: File | Blob
): Promise<{ body: File | Blob | Uint8Array; contentEncoding?: string }> => {
    const isCompressible = COMPRESSIBLE_TYPES.has(file.type) || file.type.startsWith('text/');
    // Imagens/PDF/binários e arquivos grandes: passa o Blob direto (evita cópia via arrayBuffer)
    if (!isCompressible || file.size > MAX_COMPRESS_BYTES) return { body: file };
    const raw = new Uint8Array(await file.arrayBuffer());
    const stream = new Blob([raw]).stream().pipeThrough(new CompressionStream('gzip'));
    const gzipped = new Uint8Array(await new Response(stream).arrayBuffer());
    return { body: gzipped, contentEncoding: 'gzip' };
};

/**
 * Faz upload de um arquivo para o Cloudflare R2
 * @param file - Arquivo a ser enviado
 * @param path - Caminho completo no bucket (ex: companies/123/assets/456/image.jpg)
 * @param onProgress - Função opcional de callback chamada durante o progresso do upload
 * @returns Objeto com path e URL pública
 */
export const uploadFile = async (file: File | Blob, path: string, onProgress?: (progress: number) => void): Promise<UploadResult> => {
    const bucketName = import.meta.env.VITE_R2_BUCKET_NAME;

    if (!bucketName) {
        throw new Error('Nome do bucket R2 não configurado.');
    }

    // Log diagnóstico em dev
    if (import.meta.env.DEV) {
        const sizeKB = (file.size / 1024).toFixed(1);
        console.log(`[r2Service] Upload: ${sizeKB} KB | ${file.type || 'unknown'} | → ${path}`);
    }

    const maxBytes = getMaxUploadBytes();
    if (file.size > maxBytes) {
        throw new Error(`Arquivo de ${(file.size / 1024 / 1024).toFixed(1)} MB passa do limite de ${Math.round(maxBytes / 1024 / 1024)} MB.`);
    }

    try {
        const { body, contentEncoding } = await maybeCompress(file);

        requireWorker();
        onProgress?.(0);
        await workerUpload(path, body, file.type, contentEncoding, onProgress);
        return { path, publicUrl: getPublicUrl(path) };
    } catch (error) {
        console.error('Erro ao fazer upload para R2:', {
            bucket: bucketName,
            key: path,
            contentType: file.type,
            error: error instanceof Error ? { message: error.message, name: error.name, stack: error.stack } : error
        });
        throw new Error(`Falha no upload para o bucket ${bucketName}: ${error instanceof Error ? error.message : 'Erro desconhecido'}`);
    }
};

/**
 * "Remove" um arquivo do Cloudflare R2: nada é apagado em definitivo — o
 * arquivo vai para a lixeira do bucket (trash/<caminho>), esvaziada por regra
 * de ciclo de vida do R2. Arquivo inexistente é ignorado.
 * @param path - Caminho completo do arquivo no bucket
 */
export const deleteFile = async (path: string): Promise<void> => {
    await trashFiles([path]);
};

/**
 * Baixa o conteúdo de um arquivo do Cloudflare R2.
 * Arquivos comprimidos (gzip, conforme maybeCompress no upload) são descomprimidos automaticamente.
 * @param path - Caminho completo do arquivo no bucket
 * @returns Blob com o conteúdo do arquivo
 */
export const downloadFile = async (path: string): Promise<Blob> => {
    const bucketName = import.meta.env.VITE_R2_BUCKET_NAME;
    if (!bucketName) {
        throw new Error('Nome do bucket R2 não configurado.');
    }

    try {
        requireWorker();
        const response = await workerRequest('GET', `/objects/${encodeKey(path)}`);
        if (!response.ok) throw await workerError(response, 'baixar');
        let bytes = new Uint8Array(await response.arrayBuffer());
        const isGzip = response.headers.get('X-File-Encoding') === 'gzip' || (bytes[0] === 0x1f && bytes[1] === 0x8b);
        if (isGzip) {
            const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
            bytes = new Uint8Array(await new Response(stream).arrayBuffer());
        }
        return new Blob([bytes], { type: response.headers.get('Content-Type') || 'application/octet-stream' });
    } catch (error) {
        console.error('Erro ao baixar arquivo do R2:', error);
        throw new Error(`Falha ao baixar: ${error instanceof Error ? error.message : 'Erro desconhecido'}`);
    }
};

/**
 * Gera URL pública para um arquivo no R2
 * @param path - Caminho do arquivo no bucket
 * @returns URL pública completa
 */
export const getPublicUrl = (path: string): string => {
    const publicUrl = import.meta.env.VITE_R2_PUBLIC_URL;
    const bucketName = import.meta.env.VITE_R2_BUCKET_NAME;

    if (!publicUrl) {
        throw new Error('URL pública do R2 não configurada.');
    }

    // Remove trailing slash se existir
    const baseUrl = publicUrl.endsWith('/') ? publicUrl.slice(0, -1) : publicUrl;

    // Remove leading slash do path se existir
    const cleanPath = path.startsWith('/') ? path.slice(1) : path;

    return `${baseUrl}/${cleanPath}`;
};

/**
 * Valida se as configurações do R2 estão presentes
 * @returns true se todas as configurações necessárias estão presentes
 */
export const isR2Configured = (): boolean =>
    !!(WORKER_URL && import.meta.env.VITE_R2_BUCKET_NAME && import.meta.env.VITE_R2_PUBLIC_URL);

/**
 * "Remove" vários arquivos do Cloudflare R2: vão para a lixeira (trash/),
 * como em deleteFile.
 * @param paths - Lista de caminhos completos dos arquivos no bucket
 */
export const deleteFiles = async (paths: string[]): Promise<void> => {
    await trashFiles(paths);
};

export interface UploadFileInput {
    file: File | Blob;
    path: string;
}

/**
 * Upload paralelo de N arquivos com progresso agregado (0-100).
 */
export const uploadFiles = async (
    files: UploadFileInput[],
    onProgress?: (progress: number) => void
): Promise<UploadResult[]> => {
    if (files.length === 0) return [];
    if (files.length === 1) {
        return [await uploadFile(files[0].file, files[0].path, onProgress)];
    }

    const sizes = files.map((f) => f.file.size || 0);
    const totalBytes = sizes.reduce((a, b) => a + b, 0) || 1;
    const loaded = new Array(files.length).fill(0);

    const report = () => {
        if (!onProgress) return;
        const done = loaded.reduce((a, b) => a + b, 0);
        onProgress(Math.min(99, Math.round((done / totalBytes) * 100)));
    };

    try {
        const results = await Promise.all(
            files.map((item, index) =>
                uploadFile(item.file, item.path, (p) => {
                    loaded[index] = (sizes[index] * p) / 100;
                    report();
                }).then((result) => {
                    loaded[index] = sizes[index];
                    report();
                    return result;
                })
            )
        );
        onProgress?.(100);
        return results;
    } catch (error) {
        console.error('Erro em uploadFiles:', error);
        throw error;
    }
};

const extensionForType = (mime: string, fallbackPath: string): string => {
    if (mime === 'image/webp') return 'webp';
    if (mime === 'image/png') return 'png';
    if (mime === 'image/jpeg' || mime === 'image/jpg') return 'jpg';
    const m = fallbackPath.match(/\.([a-zA-Z0-9]+)$/);
    return m ? m[1].toLowerCase() : 'webp';
};

/**
 * Comprime e sobe original + variantes (.medium / .thumb) em paralelo.
 * A normalização de extensão garante que o path do banco bate com o arquivo real.
 */
export const uploadImageWithVariants = async (
    file: File | Blob,
    originalPath: string,
    onProgress?: (progress: number) => void,
    compressionOptions?: CompressionOptions
): Promise<UploadResult & { filename: string }> => {
    const variants = await compressAndGenerateVariants(file, compressionOptions);
    const ext = extensionForType(variants.original.type, originalPath);
    const normalizedPath = originalPath.replace(/(\.[^./?]+)$/, `.${ext}`);

    const jobs: UploadFileInput[] = [
        { file: variants.original, path: normalizedPath },
        { file: variants.medium, path: addVariantToPath(normalizedPath, 'medium') },
        { file: variants.thumb, path: addVariantToPath(normalizedPath, 'thumb') },
    ];

    await uploadFiles(jobs, onProgress);

    const filename = normalizedPath.split('/').pop() || normalizedPath;
    return {
        path: normalizedPath,
        filename,
        publicUrl: getPublicUrl(normalizedPath),
    };
};

/**
 * Copia um arquivo (e variantes, se existirem) dentro do Cloudflare R2
 * @param srcKey - Caminho do arquivo de origem (ex: companies/1/orders/1/images/img.jpg)
 * @param destKey - Caminho de destino
 */
export const copyFile = async (srcKey: string, destKey: string): Promise<void> => {
    const bucketName = import.meta.env.VITE_R2_BUCKET_NAME;

    if (!bucketName) {
        throw new Error('Nome do bucket R2 não configurado.');
    }

    try {
        requireWorker();
        const response = await workerRequest('POST', '/copy', { src: srcKey, dest: destKey });
        if (!response.ok) throw await workerError(response, 'copiar');
    } catch (error) {
        console.error('Erro ao copiar arquivo no R2:', error);
        throw new Error(`Falha ao copiar: ${error instanceof Error ? error.message : 'Erro desconhecido'}`);
    }
};

/**
 * Move arquivos para a lixeira do bucket (trash/<caminho>) em vez de apagar.
 * O worker copia e só então apaga o original; arquivo inexistente é ignorado.
 * @param paths - Caminhos completos (original e variantes)
 */
export const trashFiles = async (paths: string[]): Promise<void> => {
    if (!paths || paths.length === 0) return;
    const bucketName = import.meta.env.VITE_R2_BUCKET_NAME;
    if (!bucketName) throw new Error('Nome do bucket R2 não configurado.');

    try {
        requireWorker();
        for (let i = 0; i < paths.length; i += 30) {
            const response = await workerRequest('POST', '/trash', { keys: paths.slice(i, i + 30) });
            if (!response.ok) throw await workerError(response, 'mover para a lixeira');
        }
    } catch (error) {
        console.error('Erro ao mover arquivos para a lixeira do R2:', error);
        throw new Error(`Falha ao mover para a lixeira: ${error instanceof Error ? error.message : 'Erro desconhecido'}`);
    }
};

/** Envia uma foto ao bucket privado (Comunidade). Não existe endereço público: leia com downloadPrivateFile. */
export const uploadPrivateFile = async (file: File | Blob, path: string, onProgress?: (progress: number) => void): Promise<void> => {
    requireWorker();
    const maxBytes = getMaxUploadBytes();
    if (file.size > maxBytes) throw new Error(`A foto passa do limite de ${Math.round(maxBytes / 1024 / 1024)} MB.`);
    await workerUpload(path, file, file.type, undefined, onProgress, 'private');
};

/** Baixa uma foto do bucket privado. O Worker confere no banco se a pessoa pode vê-la. */
export const downloadPrivateFile = async (path: string): Promise<Blob> => {
    requireWorker();
    const response = await workerRequest('GET', `/private/${encodeKey(path)}`);
    if (!response.ok) throw await workerError(response, 'baixar a foto');
    return response.blob();
};

export const r2Service = {
    uploadFile,
    uploadFiles,
    uploadImageWithVariants,
    copyFile,
    deleteFile,
    deleteFiles,
    trashFiles,
    downloadFile,
    uploadPrivateFile,
    downloadPrivateFile,
    getPublicUrl,
    isR2Configured,
};
