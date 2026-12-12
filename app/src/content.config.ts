import { defineCollection } from 'astro:content';
import { z } from 'astro:content';
import { glob } from 'astro/loaders';

/* Koleksi blog: file MDX di src/content/blog/ — dihasilkan pipeline seo/ (review-first). */
const blog = defineCollection({
  loader: glob({ pattern: '**/*.mdx', base: './src/content/blog' }),
  schema: z.object({
    title: z.string(),
    description: z.string().max(170),
    pubDate: z.coerce.date(),
    updated: z.coerce.date().optional(),
    draft: z.boolean().default(false),
    keyword: z.string().optional(),
    category: z.string().optional(),
    image: z.string().optional(),
    faq: z.array(z.object({ q: z.string(), a: z.string() })).default([]),
  }),
});

export const collections = { blog };
