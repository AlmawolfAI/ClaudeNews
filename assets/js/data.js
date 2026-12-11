// Carga y consultas sobre data/editions.json y data/items.json.

async function getJSON(path) {
  const res = await fetch(path, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`No se pudo cargar ${path} (${res.status})`);
  return res.json();
}

export async function loadData() {
  const [editions, itemsFile, casosFile] = await Promise.all([
    getJSON('data/editions.json'),
    getJSON('data/items.json'),
    getJSON('data/casos.json').catch(() => null), // los casos de uso v2 son opcionales
  ]);
  const ediciones = [...editions.ediciones].sort((a, b) => b.desde.localeCompare(a.desde)); // más reciente primero
  const items = itemsFile.items
    // Los casos antiguos (tipo "caso" en items.json) se migraron a data/casos.json.
    .filter((it) => it.estado === 'aprobado' && it.tipo !== 'caso')
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || a.id.localeCompare(b.id));
  // Cada caso se trata como un ítem de tipo "caso" para que le apliquen los mismos filtros.
  const casos = (casosFile?.casos ?? [])
    .map((c) => ({ ...c, tipo: 'caso' }))
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || a.id.localeCompare(b.id));
  const conectoresActivos = new Set(casosFile?.conectoresActivos ?? []);
  return { sitio: editions.sitio, ediciones, items, casos, conectoresActivos, actualizado: itemsFile.actualizado };
}

/** Ítems cuya fecha cae dentro de la edición (hasta inclusive; null = abierta). */
export const itemsOfEdition = (items, ed) =>
  items.filter((it) => it.fecha >= ed.desde && (!ed.hasta || it.fecha <= ed.hasta));

/** URL principal de un ítem: la fuente; en un repo sin fuente propia, el repositorio. */
export function itemUrl(it) {
  return it.fuente?.url ?? (it.tipo === 'repo' ? it.repoUrl : null) ?? null;
}

export const youtubeThumb = (id) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
