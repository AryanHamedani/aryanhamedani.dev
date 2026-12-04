import { getCollection } from 'astro:content';
import type { APIContext } from 'astro';
import { SITE_ORIGIN, buildCanonicalUrl } from '../lib/seo';

const STATIC_ROUTES = [
  '/',
  '/about/',
  '/ask/',
  '/books/',
  '/contact/',
  '/notes/',
  '/now/',
  '/projects/',
  '/setup/',
  '/work/',
  '/writing/',
] as const;

interface SitemapEntry {
  loc: string;
  lastmod?: string;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export async function GET(context: APIContext) {
  const origin = (context.site?.toString() ?? SITE_ORIGIN).replace(/\/+$/, '');

  const [workEntries, writingEntries, bookEntries] = await Promise.all([
    getCollection('work', ({ data }) => !data.draft),
    getCollection('writing', ({ data }) => !data.draft),
    getCollection('books', ({ data }) => !data.draft),
  ]);

  const byLoc = new Map<string, SitemapEntry>();

  for (const path of STATIC_ROUTES) {
    const loc = buildCanonicalUrl(path, origin);
    byLoc.set(loc, { loc });
  }

  for (const entry of workEntries) {
    const loc = buildCanonicalUrl(`/work/${entry.id}/`, origin);
    byLoc.set(loc, { loc });
  }

  for (const post of writingEntries) {
    const loc = buildCanonicalUrl(`/writing/${post.id}/`, origin);
    const lastmodDate = post.data.updatedDate ?? post.data.pubDate;
    byLoc.set(loc, {
      loc,
      lastmod: lastmodDate.toISOString().slice(0, 10),
    });
  }

  for (const book of bookEntries) {
    const loc = buildCanonicalUrl(`/books/${book.id}/`, origin);
    byLoc.set(loc, { loc });
  }

  const entries = Array.from(byLoc.values()).sort((a, b) => a.loc.localeCompare(b.loc));

  const body = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...entries.map((entry) =>
      entry.lastmod
        ? `  <url><loc>${escapeXml(entry.loc)}</loc><lastmod>${escapeXml(entry.lastmod)}</lastmod></url>`
        : `  <url><loc>${escapeXml(entry.loc)}</loc></url>`,
    ),
    '</urlset>',
    '',
  ].join('\n');

  return new Response(body, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
    },
  });
}
