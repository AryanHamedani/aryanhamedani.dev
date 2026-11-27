import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const work = defineCollection({
  loader: glob({ pattern: '**/*.{md,mdx}', base: './src/content/work' }),
  schema: z.object({
    title: z.string(),
    summary: z.string(),
    company: z.string(),
    role: z.string(),
    period: z.string(),
    featured: z.boolean().default(false),
    order: z.number().int().default(100),
    metrics: z.array(z.string()).default([]),
    stack: z.array(z.string()).default([]),
    draft: z.boolean().default(false),
  }),
});

const writing = defineCollection({
  loader: glob({ pattern: '**/*.{md,mdx}', base: './src/content/writing' }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    pubDate: z.coerce.date(),
    updatedDate: z.coerce.date().optional(),
    lang: z.enum(['en', 'fa']).default('en'),
    tags: z.array(z.string()).default([]),
    featured: z.boolean().default(false),
    draft: z.boolean().default(false),
  }),
});

const projects = defineCollection({
  loader: glob({ pattern: '**/*.{md,mdx}', base: './src/content/projects' }),
  schema: z.object({
    name: z.string(),
    tagline: z.string(),
    repoUrl: z.string().url(),
    homepageUrl: z.string().url().optional(),
    language: z.string(),
    category: z.enum(['backend', 'infra', 'desktop', 'tooling', 'theme']).default('tooling'),
    highlights: z.array(z.string()).default([]),
    featured: z.boolean().default(false),
    order: z.number().int().default(100),
  }),
});

const books = defineCollection({
  loader: glob({ pattern: '**/*.{md,mdx}', base: './src/content/books' }),
  schema: z.object({
    title: z.string(),
    author: z.string(),
    category: z.string().default('Engineering'),
    yearRead: z.number().int().optional(),
    rating: z.number().min(1).max(5).optional(),
    verdict: z.string().optional(),
    status: z.enum(['read', 'reading']).default('read'),
    order: z.number().int().default(100),
    draft: z.boolean().default(false),
  }),
});

export const collections = { work, writing, projects, books };
