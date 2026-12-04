import { profile } from '../data/profile';

export const SITE_ORIGIN = 'https://aryanhamedani.dev';
export const DEFAULT_OG_IMAGE_PATH = '/og.png';
export const DEFAULT_OG_IMAGE_ALT = 'Aryan Hamedani - Backend & Systems Engineering';
export const TWITTER_HANDLE = '@0xAryanH';

export const SAME_AS_URLS = [
  'https://github.com/AryanHamedani',
  'https://linkedin.com/in/aryan-hamedani',
  'https://x.com/0xAryanH',
  'https://t.me/tentoria',
] as const;

export const EXCLUDED_SITEMAP_PATHS = new Set([
  '/admin',
  '/admin/',
  '/notes/submit',
  '/notes/submit/',
  '/404',
  '/404/',
  '/404.html',
  '/sitemap.xml',
]);

/**
 * Normalize a pathname to match Astro's directory-style trailing-slash URLs
 * and Cloudflare Workers Assets canonical routing (e.g. "/about" -> "/about/").
 */
export function normalizeCanonicalPath(rawPath: string): string {
  const withoutQuery = (rawPath.split(/[?#]/)[0] || '/').trim();
  const withLeading = withoutQuery.startsWith('/') ? withoutQuery : `/${withoutQuery}`;
  const collapsed = withLeading.replace(/\/{2,}/g, '/');

  if (collapsed === '/' || /\.[a-z0-9]+$/i.test(collapsed)) {
    return collapsed;
  }

  return collapsed.endsWith('/') ? collapsed : `${collapsed}/`;
}

export function buildCanonicalUrl(rawPath: string, origin = SITE_ORIGIN): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  return `${cleanOrigin}${normalizeCanonicalPath(rawPath)}`;
}

export function shouldIncludeInSitemap(pageUrl: string): boolean {
  let pathname: string;
  try {
    pathname = new URL(pageUrl).pathname;
  } catch {
    pathname = pageUrl;
  }

  if (EXCLUDED_SITEMAP_PATHS.has(pathname)) return false;
  if (pathname.startsWith('/admin/') || pathname.startsWith('/api/')) return false;
  return true;
}

/**
 * Escape `<` as `\u003c` so embedded JSON-LD can never break out of `<script>`.
 */
export function serializeJsonLd(data: Record<string, unknown> | Array<Record<string, unknown>>): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

export function extractIsoYearDate(period: string): string | undefined {
  const matches = period.match(/\b(20\d{2})\b/g);
  if (!matches || matches.length === 0) return undefined;
  const latestYear = matches[matches.length - 1];
  return `${latestYear}-01-01T00:00:00.000Z`;
}

export function buildPersonSchema(): Record<string, unknown> {
  return {
    '@type': 'Person',
    '@id': `${SITE_ORIGIN}/#person`,
    name: profile.name,
    url: `${SITE_ORIGIN}/`,
    jobTitle: profile.role,
    description: profile.subheadline,
    image: `${SITE_ORIGIN}${DEFAULT_OG_IMAGE_PATH}`,
    worksFor: {
      '@type': 'Organization',
      name: 'Idekavan Group',
      url: 'https://idekavan.com',
    },
    knowsAbout: [
      'Python',
      'Django',
      'PostgreSQL',
      'Go',
      'Kafka',
      'Kubernetes',
      'Distributed Systems',
      'Backend Engineering',
    ],
    sameAs: [...SAME_AS_URLS],
  };
}

export function buildWebSiteSchema(): Record<string, unknown> {
  return {
    '@type': 'WebSite',
    '@id': `${SITE_ORIGIN}/#website`,
    name: profile.name,
    url: `${SITE_ORIGIN}/`,
    description: profile.subheadline,
    inLanguage: 'en',
    author: { '@id': `${SITE_ORIGIN}/#person` },
  };
}

export interface BreadcrumbItem {
  name: string;
  path: string;
}

export function buildBreadcrumbSchema(items: BreadcrumbItem[]): Record<string, unknown> {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: buildCanonicalUrl(item.path),
    })),
  };
}

export function buildHomeJsonLd(): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@graph': [buildPersonSchema(), buildWebSiteSchema()],
  };
}

export function buildAboutJsonLd(): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      buildPersonSchema(),
      buildWebSiteSchema(),
      buildBreadcrumbSchema([
        { name: 'Home', path: '/' },
        { name: 'About', path: '/about/' },
      ]),
    ],
  };
}

export function buildTechArticleJsonLd(opts: {
  title: string;
  description: string;
  slug: string;
  datePublished?: string;
  keywords?: string[];
}): Record<string, unknown> {
  const url = buildCanonicalUrl(`/work/${opts.slug}/`);
  const article: Record<string, unknown> = {
    '@type': 'TechArticle',
    headline: opts.title,
    description: opts.description,
    url,
    mainEntityOfPage: { '@type': 'WebPage', '@id': url },
    image: `${SITE_ORIGIN}${DEFAULT_OG_IMAGE_PATH}`,
    inLanguage: 'en',
    author: {
      '@type': 'Person',
      name: profile.name,
      url: `${SITE_ORIGIN}/`,
    },
    publisher: {
      '@type': 'Person',
      name: profile.name,
      url: `${SITE_ORIGIN}/`,
    },
  };

  if (opts.datePublished) {
    article.datePublished = opts.datePublished;
  }
  if (opts.keywords && opts.keywords.length > 0) {
    article.keywords = opts.keywords;
  }

  return {
    '@context': 'https://schema.org',
    '@graph': [
      article,
      buildBreadcrumbSchema([
        { name: 'Home', path: '/' },
        { name: 'Work', path: '/work/' },
        { name: opts.title, path: `/work/${opts.slug}/` },
      ]),
    ],
  };
}

export function buildBlogPostingJsonLd(opts: {
  title: string;
  description: string;
  slug: string;
  pubDate: Date;
  updatedDate?: Date;
  lang?: string;
  tags?: string[];
}): Record<string, unknown> {
  const url = buildCanonicalUrl(`/writing/${opts.slug}/`);
  const post: Record<string, unknown> = {
    '@type': 'BlogPosting',
    headline: opts.title,
    description: opts.description,
    url,
    mainEntityOfPage: { '@type': 'WebPage', '@id': url },
    image: `${SITE_ORIGIN}${DEFAULT_OG_IMAGE_PATH}`,
    datePublished: opts.pubDate.toISOString(),
    dateModified: (opts.updatedDate ?? opts.pubDate).toISOString(),
    inLanguage: opts.lang ?? 'en',
    author: {
      '@type': 'Person',
      name: profile.name,
      url: `${SITE_ORIGIN}/`,
    },
    publisher: {
      '@type': 'Person',
      name: profile.name,
      url: `${SITE_ORIGIN}/`,
    },
  };

  if (opts.tags && opts.tags.length > 0) {
    post.keywords = opts.tags;
  }

  return {
    '@context': 'https://schema.org',
    '@graph': [
      post,
      buildBreadcrumbSchema([
        { name: 'Home', path: '/' },
        { name: 'Writing', path: '/writing/' },
        { name: opts.title, path: `/writing/${opts.slug}/` },
      ]),
    ],
  };
}

export function buildBooksCollectionJsonLd(opts: {
  description: string;
  books: Array<{ id: string; title: string; author: string }>;
}): Record<string, unknown> {
  const url = buildCanonicalUrl('/books/');
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        name: 'Reading Log',
        description: opts.description,
        url,
        inLanguage: 'en',
        author: {
          '@type': 'Person',
          name: profile.name,
          url: `${SITE_ORIGIN}/`,
        },
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: opts.books.length,
          itemListElement: opts.books.map((book, idx) => ({
            '@type': 'ListItem',
            position: idx + 1,
            name: book.title,
            url: buildCanonicalUrl(`/books/${book.id}/`),
          })),
        },
      },
      buildBreadcrumbSchema([
        { name: 'Home', path: '/' },
        { name: 'Books', path: '/books/' },
      ]),
    ],
  };
}

export function buildBookReviewJsonLd(opts: {
  slug: string;
  title: string;
  author: string;
  verdict?: string;
  rating?: number;
  yearRead?: number;
}): Record<string, unknown> {
  const url = buildCanonicalUrl(`/books/${opts.slug}/`);
  const review: Record<string, unknown> = {
    '@type': 'Review',
    name: `Notes on ${opts.title}`,
    url,
    inLanguage: 'en',
    reviewBody: opts.verdict ?? `Reading notes on ${opts.title} by ${opts.author}.`,
    author: {
      '@type': 'Person',
      name: profile.name,
      url: `${SITE_ORIGIN}/`,
    },
    itemReviewed: {
      '@type': 'Book',
      name: opts.title,
      author: {
        '@type': 'Person',
        name: opts.author,
      },
    },
  };

  if (typeof opts.rating === 'number') {
    review.reviewRating = {
      '@type': 'Rating',
      ratingValue: opts.rating,
      bestRating: 5,
      worstRating: 1,
    };
  }
  if (typeof opts.yearRead === 'number') {
    review.datePublished = `${opts.yearRead}-01-01`;
  }

  return {
    '@context': 'https://schema.org',
    '@graph': [
      review,
      buildBreadcrumbSchema([
        { name: 'Home', path: '/' },
        { name: 'Books', path: '/books/' },
        { name: opts.title, path: `/books/${opts.slug}/` },
      ]),
    ],
  };
}
