export const CIRCUITS_PER_DIAGRAM_PAGE = 10;
export const DIAGRAM_SINGLE_PAGE_MAX = 14;

export function shouldPaginateDiagram(circuitCount: number): boolean {
  return circuitCount > DIAGRAM_SINGLE_PAGE_MAX;
}

/** Keep each circuit sheet within its page capacity; an empty panel still gets one sheet. */
export function paginateCircuitPages<T>(
  items: readonly T[],
  pageSize = CIRCUITS_PER_DIAGRAM_PAGE,
): T[][] {
  const size = Math.max(1, Math.floor(pageSize) || CIRCUITS_PER_DIAGRAM_PAGE);
  if (items.length === 0) return [[]];
  return Array.from({ length: Math.ceil(items.length / size) }, (_, page) =>
    items.slice(page * size, (page + 1) * size),
  );
}
