/** URL pública de um arquivo no R2 (isolada: `import.meta` não roda nos testes node). */
export const r2PublicUrl = (path: string, filename: string): string =>
    `${import.meta.env.VITE_R2_PUBLIC_URL}/${path}/${filename}`;
