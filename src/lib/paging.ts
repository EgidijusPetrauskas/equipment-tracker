export const RECORD_PAGE_SIZE = 50;

export type PageResult<T> = {
  rows: T[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
};

export function parsePage(value: unknown): number {
  const raw = Array.isArray(value) ? value[0] : value;
  const page = Number(raw);
  if (!Number.isInteger(page) || page < 1) return 1;
  return page;
}

export function pageCountFor(total: number, pageSize = RECORD_PAGE_SIZE): number {
  return Math.max(1, Math.ceil(Math.max(0, total) / pageSize));
}

export function clampPage(
  page: number,
  total: number,
  pageSize = RECORD_PAGE_SIZE,
): number {
  return Math.min(Math.max(1, page), pageCountFor(total, pageSize));
}

export function pageOffset(page: number, pageSize = RECORD_PAGE_SIZE): number {
  return (Math.max(1, page) - 1) * pageSize;
}

export function likeNeedle(search: string): string {
  return `%${search.trim().toLowerCase().replace(/[\\%_]/g, "\\$&")}%`;
}

export function recordsHref(
  basePath: string,
  params: Record<string, string | number | undefined | null>,
): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value == null) continue;
    const text = String(value).trim();
    if (!text) continue;
    if (key === "page" && text === "1") continue;
    if (key === "historyPage" && text === "1") continue;
    if (key === "contentsPage" && text === "1") continue;
    if (key === "holdingsPage" && text === "1") continue;
    if (key === "kind" && text === "all") continue;
    if (key === "view" && text !== "archived") continue;
    search.set(key, text);
  }
  const query = search.toString();
  return query ? `${basePath}?${query}` : basePath;
}
