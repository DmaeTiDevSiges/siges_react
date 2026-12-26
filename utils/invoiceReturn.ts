/**
 * Volta do detalhe do material para a NF de onde ele foi aberto. A lista lembra a
 * nota; só o "voltar" do material a arma (sair por outro caminho não reabre nada).
 */
let remembered: string | null = null;
let armed: string | null = null;

export const rememberInvoice = (invoiceId: string | null): void => { remembered = invoiceId; };
/** Chamado no voltar do material. */
export const armInvoiceReturn = (): void => { armed = remembered; remembered = null; };
export const invoiceToReopen = (): string | null => armed;
export const clearInvoiceReturn = (): void => { armed = null; };

/** Volta da visita aberta em Pendentes de NFs: o painel reabre nessa aba, uma vez. */
let pendingsArmed = false;
export const armPendingsReturn = (): void => { pendingsArmed = true; };
export const pendingsToReopen = (): boolean => pendingsArmed;
export const clearPendingsReturn = (): void => { pendingsArmed = false; };
