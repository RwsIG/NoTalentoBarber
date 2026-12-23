/**
 * Nome da barbearia usado no título da aba, no logo e no rodapé.
 * Enquanto o servidor não responde, usa o último nome visto neste aparelho
 * (guardado no navegador), para a aba nunca mostrar um nome antigo.
 */
export const DEFAULT_SHOP_NAME = "No Talento";
const KEY = "notalento:shop-name";

export function cachedShopName(): string {
  try {
    return localStorage.getItem(KEY)?.trim() || DEFAULT_SHOP_NAME;
  } catch {
    return DEFAULT_SHOP_NAME;
  }
}

export function rememberShopName(name: string) {
  try {
    if (name.trim()) localStorage.setItem(KEY, name.trim());
  } catch {
    // navegador sem armazenamento (modo privado): segue sem cache
  }
}

export function pageTitle(name: string) {
  return `${name} — Agende seu corte`;
}
