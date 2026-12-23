type Service = { id: number; name: string; description: string; priceCents: number };

const key = (name: string) => name.normalize("NFD").replace(/\p{Diacritic}/gu, "")
  .toLowerCase().trim().replace(/\s+/g, " ");

/** O + identifica um combo. Os componentes precisam bater com serviços cadastrados. */
export function isCombo(service: Service) {
  return [service.name, service.description].some(text => text.split("+").filter(part => part.trim()).length > 1);
}

export function catalogCombos<T extends Service>(catalog: T[]) {
  const individuals = catalog.filter(service => !isCombo(service));
  const names = new Map<string, T | undefined>();
  for (const service of individuals) {
    const name = key(service.name);
    names.set(name, names.has(name) ? undefined : service);
  }
  return catalog.filter(isCombo).map(service => {
    for (const text of [service.description, service.name]) {
      const parts = text.split("+").map(part => names.get(key(part)));
      if (parts.length > 1 && parts.every((part): part is T => !!part) && new Set(parts).size === parts.length) {
        return { service, parts };
      }
    }
    return { service, parts: [] as T[] };
  });
}
