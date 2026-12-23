/** The pages in tabs that remember the open one: going from one game to the next stays on the same tab. */
export type TabbedPage = "match" | "champion";

const key = (page: TabbedPage) => `los.tab.${page}`;

/** The tab last picked on this kind of page, for as long as the browser's tab is open. */
export function lastTab(page: TabbedPage): string | null {
  try {
    return sessionStorage.getItem(key(page));
  } catch {
    return null;
  }
}

export function rememberTab(page: TabbedPage, tab: string) {
  try {
    sessionStorage.setItem(key(page), tab);
  } catch {
    // A private window: the next page opens on its first tab.
  }
}

/** The tab to open when the address names none, or one this page does not have: the last one picked if it is there, else the first. */
export function openingTab<K extends string>(tabs: readonly K[], last: string | null): K {
  return tabs.find((tab) => tab === last) ?? tabs[0];
}
