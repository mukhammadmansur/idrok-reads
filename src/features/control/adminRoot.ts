/**
 * Where the panel's modals are mounted.
 *
 * `ControlUsers` and `GrantDialogs` render their dialogs through a portal so an
 * open sheet is never clipped by the scrolling table behind it. Portals used to
 * land on `document.body`, which sits *outside* the neutral token scope that
 * `AdminLayout` declares — a dialog there would fall back to whichever themed
 * world the family last picked in the app. They mount inside the scope instead,
 * and `AdminLayout` registers that node here on mount.
 *
 * Outside the panel (or before the layout has mounted) this returns
 * `document.body`, so nothing ever throws.
 */

let scope: HTMLElement | null = null;

export function setAdminScope(node: HTMLElement | null): void {
  scope = node;
}

export function adminScope(): HTMLElement {
  return scope ?? document.body;
}
