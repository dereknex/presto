// Which branches the switch menu shows at once. A repository can have hundreds, and a
// popover here is clipped at its cap rather than scrolled (the app's own scrollable
// lists are window-sized overlays), so the menu shows one page of branches with a row
// for the ones either side of it: adding to the list only makes it longer than the cap,
// which is what "more" looked like when it seemed to add two rows.

export const BRANCH_PAGE = 6;

// The current branch first, then one page of the rest from `start`, and how many are
// before and after it. Offsets outside the list settle inside it.
export function branchPage(names, current, start = 0, size = BRANCH_PAGE) {
  const ordered =
    current && names.includes(current)
      ? [current, ...names.filter((name) => name !== current)]
      : names;
  const total = ordered.length;
  const from = total ? Math.min(Math.max(0, Math.floor(start) || 0), total - 1) : 0;
  const visible = ordered.slice(from, from + size);
  return {
    visible,
    total,
    before: from,
    after: Math.max(0, total - from - visible.length),
    previous: Math.max(0, from - size),
    next: from + visible.length,
    // "7–12 of 60", for the menu's label when there are more than one page.
    range: total > size ? `${from + 1}–${from + visible.length} of ${total}` : "",
  };
}
