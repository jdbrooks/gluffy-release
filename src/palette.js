// Palette presentation only. Definitions and imported diagram objects are unchanged.
export const COMMON_SHAPES = Object.freeze(['basic-square','basic-rectangle','basic-circle','basic-ellipse','basic-rounded-rectangle','basic-diamond','basic-triangle','process','terminator','decision','on-page','data','document','database','cloud']);
export function paletteLibraries(libraries, { category = 'common', search = '' } = {}) {
  const query = search.trim().toLowerCase();
  if (category === 'common' && !query) {
    const definitions = new Map(libraries.flatMap(library => library.shapes).map(shape => [shape.id, shape]));
    return [{ id: 'common', name: 'Common', shapes: COMMON_SHAPES.map(id => definitions.get(id)).filter(Boolean) }];
  }
  return libraries.filter(library => query || category === 'all' || category === library.id)
    .map(library => ({ ...library, shapes: library.shapes.filter(shape => `${shape.name} ${library.name} ${shape.id} ${(shape.tags || []).join(' ')}`.toLowerCase().includes(query)) }))
    .filter(library => library.shapes.length);
}
