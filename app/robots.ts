// File: app/robots.ts
import { MetadataRoute } from 'next';
import { getAppUrl } from '@/lib/app-url';
import { FACET_PARAMS } from '@/lib/listing-params';

export default function robots(): MetadataRoute.Robots {
  const baseUrl = getAppUrl();

  // Faceted/filter URLs (`?brand=A,B,C`, `?minPrice=..`, `?sort=..`, ...) are
  // effectively infinite combinations. Block them on every listing page while
  // keeping the plain /products and /category/<slug> pages (and ?page=N)
  // crawlable. Wildcard patterns are supported by Googlebot and Bingbot.
  const facetRules = FACET_PARAMS.flatMap(param => [
    `/*?${param}=`,
    `/*?*&${param}=`,
  ]);

  // A single group: Googlebot has no group of its own, so it follows `*`.
  // No `allow` rules on purpose: crawling is allowed by default, and Google
  // resolves conflicts by the longest matching rule, so an `Allow: /category/*`
  // would override `Disallow: /*?brand=` for /category/<slug>?brand=... URLs.
  return {
    rules: [
      {
        userAgent: '*',
        disallow: [
          '/search',
          '/search/*',
          ...facetRules,
          '/admin',
          '/admin/*',
          '/api',
          '/api/*',
          '/profile',
          '/orders',
          '/orders/*',
          '/cart',
        ],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
    host: baseUrl,
  };
}
