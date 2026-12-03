/**
 * Leituras usadas pelos downloads: nunca respondem com a cópia do aparelho por
 * prazo ou por "aparelho primeiro" — senão o download marcaria dado antigo como
 * atualizado. A camada offline registra aqui essas versões dos métodos.
 */
type AnyFn = (...args: any[]) => any;

const methods = new Map<string, AnyFn>();

export const registerServerMethod = (name: string, fn: AnyFn): void => {
    methods.set(name, fn);
};

export const serverData = <T extends object>(target: T): T =>
    new Proxy(target, {
        get: (obj, key) => (typeof key === 'string' && methods.get(key)) || (obj as any)[key],
    });
