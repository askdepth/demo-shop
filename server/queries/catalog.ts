// server/queries/catalog.ts
// Storefront queries used by the Amazon-style listing, home shelves and product page.
//
// The demo catalog is small (~100 products, ~20 categories), so instead of one
// SQL round-trip per facet/shelf/listing we load a single snapshot of the
// published catalog into the Next data cache and filter/sort/paginate it in
// memory. Any combination of search/filter/sort params (including crawler-made
// ones) then costs zero database queries; the snapshot is rebuilt at most once
// per CATALOG_TTL or right after a mutation revalidates the `products` /
// `categories` tags (admin edits, checkout, reviews, demo reset).
import { unstable_cache } from 'next/cache';
import { cache } from 'react';
import prisma from '@/lib/prisma';
import { CACHE_TAGS } from '@/lib/cache';

const CATALOG_TTL = 60 * 60; // seconds

export interface CardProduct {
  id: string;
  name: string;
  slug: string;
  brand: string | null;
  price: number;
  comparePrice: number | null;
  image?: string;
  rating: number;
  reviewCount: number;
  inStock: boolean;
  stockLeft: number | null;
  soldCount: number;
  category?: { name: string; slug: string };
  status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  createdAt: Date;
}

/** JSON-safe product row kept in the cached snapshot (the data cache serializes to JSON). */
interface SnapshotProduct {
  id: string;
  name: string;
  slug: string;
  brand: string | null;
  description: string | null;
  tags: string[];
  price: number;
  comparePrice: number | null;
  image: string | null;
  rating: number;
  reviewCount: number;
  soldCount: number;
  stock: number;
  trackQuantity: boolean;
  categoryId: string | null;
  createdAt: string;
}

export interface CatalogCategory {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  image: string | null;
  parentId: string | null;
}

interface CatalogSnapshot {
  products: SnapshotProduct[];
  categories: CatalogCategory[];
}

const loadCatalogSnapshot = unstable_cache(
  async (): Promise<CatalogSnapshot> => {
    const [products, categories] = await Promise.all([
      prisma.product.findMany({
        where: { status: 'PUBLISHED' },
        select: {
          id: true,
          name: true,
          slug: true,
          brand: true,
          description: true,
          tags: true,
          price: true,
          comparePrice: true,
          avgRating: true,
          reviewCount: true,
          soldCount: true,
          trackQuantity: true,
          categoryId: true,
          createdAt: true,
          images: {
            select: { url: true },
            orderBy: { position: 'asc' },
            take: 1,
          },
          inventory: { select: { available: true } },
        },
      }),
      prisma.category.findMany({
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          name: true,
          slug: true,
          description: true,
          image: true,
          parentId: true,
        },
      }),
    ]);
    return {
      products: products.map(p => ({
        id: p.id,
        name: p.name,
        slug: p.slug,
        brand: p.brand,
        description: p.description,
        tags: p.tags,
        price: Number(p.price),
        comparePrice: p.comparePrice ? Number(p.comparePrice) : null,
        image: p.images[0]?.url ?? null,
        rating: p.avgRating,
        reviewCount: p.reviewCount,
        soldCount: p.soldCount,
        stock: p.inventory.reduce((s, i) => s + i.available, 0),
        trackQuantity: p.trackQuantity,
        categoryId: p.categoryId,
        createdAt: p.createdAt.toISOString(),
      })),
      categories,
    };
  },
  ['catalog-snapshot-v1'],
  {
    tags: [CACHE_TAGS.products, CACHE_TAGS.categories, 'catalog-snapshot'],
    revalidate: CATALOG_TTL,
  }
);

/** Request-deduplicated snapshot accessor. */
const getCatalog = cache(() => loadCatalogSnapshot());

function toCard(
  p: SnapshotProduct,
  cats: Map<string, CatalogCategory>
): CardProduct {
  const cat = p.categoryId ? cats.get(p.categoryId) : undefined;
  return {
    id: p.id,
    name: p.name,
    slug: p.slug,
    brand: p.brand,
    price: p.price,
    comparePrice: p.comparePrice,
    image: p.image ?? undefined,
    rating: p.rating,
    reviewCount: p.reviewCount,
    inStock: !p.trackQuantity || p.stock > 0,
    stockLeft: p.trackQuantity && p.stock > 0 && p.stock <= 5 ? p.stock : null,
    soldCount: p.soldCount,
    category: cat ? { name: cat.name, slug: cat.slug } : undefined,
    status: 'PUBLISHED',
    createdAt: new Date(p.createdAt),
  };
}

function categoryMap(snap: CatalogSnapshot) {
  return new Map(snap.categories.map(c => [c.id, c]));
}

export type SortKey =
  | 'featured'
  | 'price-low'
  | 'price-high'
  | 'rating'
  | 'newest'
  | 'popular'
  | 'discount';

export interface ListParams {
  q?: string;
  category?: string;
  brands?: string[];
  minPrice?: number;
  maxPrice?: number;
  minRating?: number;
  inStockOnly?: boolean;
  dealsOnly?: boolean;
  sort?: string;
  page?: number;
  limit?: number;
}

/** Ids of a category and its direct children; undefined = no category filter, [] = unknown slug. */
function categoryIds(
  snap: CatalogSnapshot,
  slug?: string
): Set<string> | undefined {
  if (!slug) return undefined;
  const cat = snap.categories.find(c => c.slug === slug);
  if (!cat) return new Set();
  return new Set([
    cat.id,
    ...snap.categories.filter(c => c.parentId === cat.id).map(c => c.id),
  ]);
}

const includesCI = (haystack: string | null | undefined, needle: string) =>
  !!haystack && haystack.toLowerCase().includes(needle);

/** Search words + category scope (same semantics as the former SQL `baseWhere`). */
function baseFilter(
  snap: CatalogSnapshot,
  p: Pick<ListParams, 'q' | 'category'>
): SnapshotProduct[] {
  const cats = categoryMap(snap);
  const catIds = categoryIds(snap, p.category);
  const words = (p.q ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  return snap.products.filter(prod => {
    if (catIds && !(prod.categoryId && catIds.has(prod.categoryId)))
      return false;
    const catName = prod.categoryId
      ? cats.get(prod.categoryId)?.name
      : undefined;
    return words.every(
      w =>
        includesCI(prod.name, w) ||
        includesCI(prod.brand, w) ||
        includesCI(prod.description, w) ||
        includesCI(catName, w) ||
        prod.tags.includes(w)
    );
  });
}

type Cmp = (a: SnapshotProduct, b: SnapshotProduct) => number;
const bySold: Cmp = (a, b) => b.soldCount - a.soldCount;
const byRating: Cmp = (a, b) =>
  b.rating - a.rating || b.reviewCount - a.reviewCount;
const byNewest: Cmp = (a, b) => b.createdAt.localeCompare(a.createdAt);

function discount(p: SnapshotProduct) {
  const compare = p.comparePrice ?? 0;
  return compare > p.price ? (compare - p.price) / compare : 0;
}

export async function listProducts(params: ListParams) {
  const snap = await getCatalog();
  const cats = categoryMap(snap);
  const page = Math.max(1, params.page ?? 1);
  const limit = params.limit ?? 24;
  const brands = params.brands?.length ? new Set(params.brands) : undefined;

  const matched = baseFilter(snap, params).filter(
    p =>
      (!brands || (p.brand !== null && brands.has(p.brand))) &&
      (params.minPrice === undefined || p.price >= params.minPrice) &&
      (params.maxPrice === undefined || p.price <= params.maxPrice) &&
      (!params.minRating || p.rating >= params.minRating) &&
      (!params.inStockOnly || p.stock > 0) &&
      (!params.dealsOnly || p.comparePrice !== null)
  );

  const sort = (params.sort ?? 'featured') as SortKey;
  const cmp: Cmp =
    sort === 'price-low'
      ? (a, b) => a.price - b.price
      : sort === 'price-high'
        ? (a, b) => b.price - a.price
        : sort === 'rating'
          ? byRating
          : sort === 'newest'
            ? byNewest
            : bySold;
  matched.sort(cmp);

  const total = matched.length;
  return {
    products: matched
      .slice((page - 1) * limit, page * limit)
      .map(p => toCard(p, cats)),
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

/** Brand and sub-category counts for the sidebar, scoped to the current search/category only. */
export async function getFacets(params: Pick<ListParams, 'q' | 'category'>) {
  const snap = await getCatalog();
  const scoped = baseFilter(snap, params);

  const brandCounts = new Map<string, number>();
  for (const p of scoped)
    if (p.brand) brandCounts.set(p.brand, (brandCounts.get(p.brand) ?? 0) + 1);

  const catCounts = new Map<string, number>();
  for (const p of baseFilter(snap, { q: params.q })) {
    if (p.categoryId)
      catCounts.set(p.categoryId, (catCounts.get(p.categoryId) ?? 0) + 1);
  }
  const cats = categoryMap(snap);

  const prices = scoped.map(p => p.price);
  return {
    brands: [...brandCounts]
      .map(([value, count]) => ({ value, count }))
      .sort((a, b) => b.count - a.count),
    categories: [...catCounts]
      .flatMap(([id, count]) => {
        const c = cats.get(id);
        if (!c) return [];
        const parent = c.parentId ? cats.get(c.parentId) : undefined;
        return [
          {
            slug: c.slug,
            name: c.name,
            parentSlug: parent?.slug ?? null,
            count,
          },
        ];
      })
      .sort((a, b) => b.count - a.count),
    priceMin: prices.length ? Math.min(...prices) : 0,
    priceMax: prices.length ? Math.max(...prices) : 0,
  };
}

export async function getCategoryTree() {
  const { categories } = await getCatalog();
  return categories
    .filter(c => !c.parentId)
    .map(t => ({
      ...t,
      children: categories.filter(c => c.parentId === t.id),
    }));
}

export async function getCategoryWithTrail(slug: string) {
  const { categories } = await getCatalog();
  const cat = categories.find(c => c.slug === slug);
  if (!cat) return null;
  return {
    ...cat,
    parent: categories.find(c => c.id === cat.parentId) ?? null,
    children: categories.filter(c => c.parentId === cat.id),
  };
}

export type ShelfKind = 'bestsellers' | 'deals' | 'top-rated' | 'new';

export async function getShelf(
  kind: ShelfKind,
  limit = 10,
  categorySlug?: string
) {
  const snap = await getCatalog();
  const cats = categoryMap(snap);
  const catIds = categoryIds(snap, categorySlug);
  let rows = snap.products.filter(
    p =>
      (!catIds || (p.categoryId !== null && catIds.has(p.categoryId))) &&
      (kind !== 'deals' || p.comparePrice !== null) &&
      (kind !== 'top-rated' || p.reviewCount >= 8)
  );
  rows.sort(
    kind === 'bestsellers' || kind === 'deals'
      ? bySold
      : kind === 'top-rated'
        ? byRating
        : byNewest
  );
  if (kind === 'deals') {
    rows = rows.slice(0, 60).sort((a, b) => discount(b) - discount(a));
  }
  return rows.slice(0, limit).map(p => toCard(p, cats));
}

/** Top-N product slugs by sales, used for the "Best Seller" badge. */
export async function getBestSellerSlugs(n = 12): Promise<Set<string>> {
  const { products } = await getCatalog();
  return new Set(
    [...products]
      .sort(bySold)
      .slice(0, n)
      .map(p => p.slug)
  );
}

export async function getFrequentlyBoughtWith(
  productId: string,
  categoryId: string | null
) {
  if (!categoryId) return [];
  const snap = await getCatalog();
  return snap.products
    .filter(
      p => p.categoryId === categoryId && p.id !== productId && p.stock > 0
    )
    .sort(bySold)
    .slice(0, 2)
    .map(p => toCard(p, categoryMap(snap)));
}

export async function getRelated(
  productId: string,
  categoryId: string | null,
  limit = 8
) {
  if (!categoryId) return [];
  const snap = await getCatalog();
  return snap.products
    .filter(p => p.categoryId === categoryId && p.id !== productId)
    .sort((a, b) => b.rating - a.rating)
    .slice(0, limit)
    .map(p => toCard(p, categoryMap(snap)));
}

export async function getSuggestions(q: string, limit = 8) {
  const query = q.trim().slice(0, 100);
  if (query.length < 2) return { products: [], categories: [] };
  const snap = await getCatalog();
  const cats = categoryMap(snap);
  const lower = query.toLowerCase();
  const products = snap.products
    .filter(
      p =>
        includesCI(p.name, lower) ||
        includesCI(p.brand, lower) ||
        p.tags.includes(lower)
    )
    .sort(bySold)
    .slice(0, limit)
    .map(p => {
      const cat = p.categoryId ? cats.get(p.categoryId) : undefined;
      return {
        name: p.name,
        slug: p.slug,
        category: cat ? { name: cat.name } : null,
      };
    });
  const categories = snap.categories
    .filter(c => includesCI(c.name, lower))
    .slice(0, 3)
    .map(c => ({ name: c.name, slug: c.slug }));
  return { products, categories };
}

// ---------------------------------------------------------------------------
// Product detail page: cached per slug (unknown slugs cache `null` too, so
// probing random URLs doesn't hit the database either).

/** Per-product cache tag, so review/Q&A activity on one product only refreshes that product. */
export const productTag = (slug: string) => `product:${slug}`;
/** Tag of the catalog snapshot alone (listings, shelves, facets), without the detail pages. */
export const CATALOG_SNAPSHOT_TAG = 'catalog-snapshot';

async function fetchProductDetail(slug: string) {
  const product = await prisma.product.findUnique({
    where: { slug },
    select: {
      id: true,
      name: true,
      slug: true,
      description: true,
      price: true,
      comparePrice: true,
      trackQuantity: true,
      sku: true,
      brand: true,
      bullets: true,
      specs: true,
      avgRating: true,
      reviewCount: true,
      categoryId: true,
      createdAt: true,
      category: {
        select: {
          name: true,
          slug: true,
          parent: { select: { name: true, slug: true } },
        },
      },
      images: {
        orderBy: { position: 'asc' },
        select: { url: true, altText: true },
      },
      inventory: { select: { available: true } },
    },
  });
  if (!product) return null;
  const [reviews, ratingGroups, questions] = await Promise.all([
    prisma.review.findMany({
      where: { productId: product.id },
      orderBy: [{ helpful: 'desc' }, { createdAt: 'desc' }],
      take: 30,
      select: {
        id: true,
        rating: true,
        title: true,
        body: true,
        authorName: true,
        verified: true,
        helpful: true,
        createdAt: true,
      },
    }),
    prisma.review.groupBy({
      by: ['rating'],
      where: { productId: product.id },
      _count: { _all: true },
    }),
    prisma.question.findMany({
      where: { productId: product.id },
      orderBy: [{ votes: 'desc' }, { createdAt: 'desc' }],
      take: 20,
      select: {
        id: true,
        question: true,
        answer: true,
        answeredBy: true,
        askerName: true,
        votes: true,
      },
    }),
  ]);
  const { inventory, price, comparePrice, createdAt, ...rest } = product;
  return {
    product: {
      ...rest,
      price: Number(price),
      comparePrice: comparePrice ? Number(comparePrice) : null,
      createdAt: createdAt.toISOString(),
    },
    reviews: reviews.map(r => ({ ...r, createdAt: r.createdAt.toISOString() })),
    histogram: [5, 4, 3, 2, 1].map(star => ({
      star,
      count: ratingGroups.find(g => g.rating === star)?._count._all ?? 0,
    })),
    questions,
    stock: inventory.reduce((s, i) => s + i.available, 0),
  };
}

/** Deduplicated per request, so generateMetadata and the page share one lookup. */
export const getProductDetail = cache((slug: string) =>
  unstable_cache(fetchProductDetail, ['product-detail-v1', slug], {
    tags: [CACHE_TAGS.products, CACHE_TAGS.product, productTag(slug)],
    revalidate: CATALOG_TTL,
  })(slug)
);
