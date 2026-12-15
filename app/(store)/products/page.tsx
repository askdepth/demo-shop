// File: app/(store)/products/page.tsx
import type { Metadata } from 'next';
import { ProductListing } from '@/components/store/listing';
import { hasFacetParams, type RawSearchParams } from '@/lib/listing-params';

export const dynamic = 'force-dynamic';

export async function generateMetadata(props: {
  searchParams: Promise<RawSearchParams>;
}): Promise<Metadata> {
  const sp = await props.searchParams;
  return {
    title: 'All Products',
    description: 'Browse the full catalog: filter by brand, price and customer rating.',
    // Filtered/sorted variants are not canonical listings.
    ...(hasFacetParams(sp) ? { robots: { index: false, follow: false } } : {}),
  };
}

export default async function ProductsPage(props: {
  searchParams: Promise<RawSearchParams>;
}) {
  const searchParams = await props.searchParams;
  return (
    <ProductListing
      basePath="/products"
      searchParams={searchParams}
      heading={searchParams.q ? undefined : 'All products'}
    />
  );
}
