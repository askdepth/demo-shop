// Location: lib/listing-params.ts
// Parse and build URL query strings for the product listing pages.
import type { ListParams } from '@/server/queries/catalog';

export type RawSearchParams = Record<string, string | string[] | undefined>;

/** Query params that create filtered/sorted variants of a listing page (crawl-trap candidates). */
export const FACET_PARAMS = [
  'q',
  'category',
  'brand',
  'minPrice',
  'maxPrice',
  'rating',
  'instock',
  'deals',
  'sort',
] as const;

/** True when the URL carries any filter/sort/search param (i.e. is not the canonical listing). */
export function hasFacetParams(sp: RawSearchParams): boolean {
  return FACET_PARAMS.some(k => sp[k] !== undefined);
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const num = (v: string | string[] | undefined) => {
  const n = parseFloat(one(v) ?? '');
  return Number.isFinite(n) ? n : undefined;
};

// Bounds for crawler-generated URLs (e.g. `?brand=A,B,A,B,...` repeated dozens of times).
const MAX_QUERY_LENGTH = 100;
const MAX_BRANDS = 20;
const MAX_PAGE = 100;

export function parseListing(sp: RawSearchParams, fixedCategory?: string): ListParams {
  const brands = [
    ...new Set(
      (one(sp.brand) ?? '')
        .split(',')
        .map(b => b.trim())
        .filter(Boolean)
    ),
  ].slice(0, MAX_BRANDS);
  return {
    q: one(sp.q)?.trim().slice(0, MAX_QUERY_LENGTH) || undefined,
    category: fixedCategory ?? (one(sp.category) || undefined),
    brands: brands.length ? brands : undefined,
    minPrice: num(sp.minPrice),
    maxPrice: num(sp.maxPrice),
    minRating: num(sp.rating),
    inStockOnly: one(sp.instock) === '1',
    dealsOnly: one(sp.deals) === '1',
    sort: one(sp.sort) || 'featured',
    page: Math.min(MAX_PAGE, Math.max(1, Math.floor(num(sp.page) ?? 1))),
  };
}

/** Rebuilds the query string from current params with `patch` applied (undefined/'' removes a key). */
export function buildHref(
  basePath: string,
  sp: RawSearchParams,
  patch: Record<string, string | undefined> = {}
): string {
  const out = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) {
    const val = one(v);
    if (val) out.set(k, val);
  }
  // any filter change goes back to page 1
  if (!('page' in patch)) out.delete('page');
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined || v === '') out.delete(k);
    else out.set(k, v);
  }
  const qs = out.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}
