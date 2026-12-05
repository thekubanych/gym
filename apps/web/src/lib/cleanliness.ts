import { type CleanlinessCategoryDto } from '@club/shared';

export interface CategoryGroup {
  section: string | null;
  items: CleanlinessCategoryDto[];
}

/** Items grouped by room; groups and items keep the order of the list. */
export function groupBySection(categories: readonly CleanlinessCategoryDto[]): CategoryGroup[] {
  const groups: CategoryGroup[] = [];
  for (const c of categories) {
    const last = groups.find((g) => g.section === c.section);
    if (last) last.items.push(c);
    else groups.push({ section: c.section, items: [c] });
  }
  return groups;
}

/** The color of a room by its place on the form; the same room has the same color everywhere. */
export function roomColor(index: number): { color: string; soft: string } {
  const color = `var(--room-${(index % 8) + 1})`;
  // Opaque, so it also works under sticky cells.
  return { color, soft: `color-mix(in srgb, ${color} 16%, var(--surface))` };
}
