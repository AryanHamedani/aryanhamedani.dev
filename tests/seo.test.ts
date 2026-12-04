import { describe, expect, it } from 'vitest';
import {
  buildBookReviewJsonLd,
  buildCanonicalUrl,
  buildHomeJsonLd,
  normalizeCanonicalPath,
  serializeJsonLd,
  shouldIncludeInSitemap,
} from '../src/lib/seo';

describe('SEO helpers', () => {
  it('normalizes canonical paths consistently with trailing slashes', () => {
    expect(normalizeCanonicalPath('/')).toBe('/');
    expect(normalizeCanonicalPath('/about')).toBe('/about/');
    expect(normalizeCanonicalPath('/about/')).toBe('/about/');
    expect(normalizeCanonicalPath('/books/clean-code?ref=x#top')).toBe('/books/clean-code/');
    expect(normalizeCanonicalPath('/404.html')).toBe('/404.html');
    expect(buildCanonicalUrl('/work/test')).toBe('https://aryanhamedani.dev/work/test/');
  });

  it('filters excluded routes out of the sitemap', () => {
    expect(shouldIncludeInSitemap('https://aryanhamedani.dev/')).toBe(true);
    expect(shouldIncludeInSitemap('https://aryanhamedani.dev/books/clean-code/')).toBe(true);
    expect(shouldIncludeInSitemap('https://aryanhamedani.dev/notes/')).toBe(true);
    expect(shouldIncludeInSitemap('https://aryanhamedani.dev/admin/')).toBe(false);
    expect(shouldIncludeInSitemap('https://aryanhamedani.dev/admin')).toBe(false);
    expect(shouldIncludeInSitemap('https://aryanhamedani.dev/notes/submit/')).toBe(false);
    expect(shouldIncludeInSitemap('https://aryanhamedani.dev/notes/submit')).toBe(false);
    expect(shouldIncludeInSitemap('https://aryanhamedani.dev/404')).toBe(false);
    expect(shouldIncludeInSitemap('https://aryanhamedani.dev/404/')).toBe(false);
    expect(shouldIncludeInSitemap('https://aryanhamedani.dev/404.html')).toBe(false);
    expect(shouldIncludeInSitemap('https://aryanhamedani.dev/api/notes')).toBe(false);
    expect(shouldIncludeInSitemap('https://aryanhamedani.dev/sitemap.xml')).toBe(false);
  });

  it('escapes < as \\u003c in serialized JSON-LD while remaining valid JSON', () => {
    const raw = serializeJsonLd({
      '@context': 'https://schema.org',
      name: '</script><script>alert(1)</script>',
    });
    expect(raw).not.toContain('<');
    expect(raw).toContain('\\u003c/script>');
    expect(JSON.parse(raw)).toEqual({
      '@context': 'https://schema.org',
      name: '</script><script>alert(1)</script>',
    });
  });

  it('builds Person + WebSite JSON-LD with expected sameAs links', () => {
    const data = buildHomeJsonLd() as { '@graph': Array<Record<string, unknown>> };
    const person = data['@graph'].find((n) => n['@type'] === 'Person');
    const website = data['@graph'].find((n) => n['@type'] === 'WebSite');
    expect(person?.name).toBe('Aryan Hamedani');
    expect(person?.sameAs).toContain('https://x.com/0xAryanH');
    expect(person?.sameAs).toContain('https://t.me/tentoria');
    expect(website?.url).toBe('https://aryanhamedani.dev/');
  });

  it('builds Book Review + BreadcrumbList JSON-LD', () => {
    const data = buildBookReviewJsonLd({
      slug: 'clean-code',
      title: 'Clean Code',
      author: 'Robert C. Martin',
      verdict: 'Useful in parts, dated in others.',
      rating: 3,
      yearRead: 2022,
    }) as { '@graph': Array<Record<string, unknown>> };
    const review = data['@graph'].find((n) => n['@type'] === 'Review') as Record<string, unknown>;
    const breadcrumb = data['@graph'].find((n) => n['@type'] === 'BreadcrumbList');
    expect((review.itemReviewed as Record<string, unknown>)['@type']).toBe('Book');
    expect((review.itemReviewed as Record<string, unknown>).name).toBe('Clean Code');
    expect(breadcrumb).toBeDefined();
  });
});
