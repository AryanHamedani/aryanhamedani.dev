import { z } from 'zod';
import { isSafeHttpUrl, sanitizePlainText } from './security';

const cleanString = (min: number, max: number) =>
  z
    .string()
    .transform((val) => sanitizePlainText(val))
    .pipe(z.string().min(min).max(max));

const optionalCleanString = (max: number) =>
  z
    .string()
    .optional()
    .nullable()
    .transform((val) => {
      if (val === undefined || val === null) return null;
      const cleaned = sanitizePlainText(val);
      return cleaned.length > 0 ? cleaned : null;
    })
    .pipe(z.string().max(max).nullable());

const honeypotField = z
  .string()
  .optional()
  .default('')
  .refine((val) => val.trim().length === 0, { message: 'Spam detected' });

export const langSchema = z.enum(['en', 'fa']).default('en');

export const slugSchema = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Invalid post slug');

export const contactCreateSchema = z.object({
  intent: z.enum(['hiring', 'consulting', 'hi']),
  name: cleanString(2, 120),
  email: z.string().trim().email().max(254),
  company: optionalCleanString(120),
  message: cleanString(10, 4000),
  turnstileToken: z.string().trim().min(1, 'Verification token is required'),
  website: honeypotField,
});

export const commentCreateSchema = z.object({
  postSlug: slugSchema,
  authorName: cleanString(2, 100),
  authorUrl: z
    .string()
    .optional()
    .nullable()
    .transform((val) => {
      if (!val) return null;
      const trimmed = val.trim();
      return trimmed.length > 0 ? trimmed : null;
    })
    .refine((val) => val === null || (val.length <= 300 && isSafeHttpUrl(val)), {
      message: 'Author URL must be a valid http(s) URL',
    }),
  lang: langSchema,
  body: cleanString(3, 2000),
  turnstileToken: z.string().trim().min(1, 'Verification token is required'),
  website: honeypotField,
});

export const noteCreateSchema = z.object({
  authorName: cleanString(2, 120),
  role: cleanString(2, 120),
  company: cleanString(2, 120),
  relationship: cleanString(2, 160),
  lang: langSchema,
  body: cleanString(10, 2000),
  inviteToken: z
    .string()
    .optional()
    .nullable()
    .transform((val) => {
      if (!val) return null;
      const trimmed = val.trim();
      return trimmed.length > 0 ? trimmed : null;
    })
    .pipe(z.string().max(200).nullable()),
  turnstileToken: z.string().trim().min(1, 'Verification token is required'),
  website: honeypotField,
});

export const suggestionCreateSchema = z.object({
  kind: z.enum(['topic', 'ama', 'feedback']),
  authorName: optionalCleanString(100),
  lang: langSchema,
  body: cleanString(5, 2000),
  isPublic: z.boolean().optional().default(true),
  turnstileToken: z.string().trim().min(1, 'Verification token is required'),
  website: honeypotField,
});

export const adminModerateSchema = z
  .discriminatedUnion('entity', [
    z.object({
      entity: z.literal('inquiries'),
      id: z.string().trim().min(1).max(64),
      status: z.enum(['new', 'read', 'replied', 'archived', 'spam']),
    }),
    z.object({
      entity: z.literal('peer_notes'),
      id: z.string().trim().min(1).max(64),
      status: z.enum(['pending', 'approved', 'rejected']),
    }),
    z.object({
      entity: z.literal('comments'),
      id: z.string().trim().min(1).max(64),
      status: z.enum(['pending', 'approved', 'rejected']),
    }),
    z.object({
      entity: z.literal('suggestions'),
      id: z.string().trim().min(1).max(64),
      status: z.enum(['pending', 'approved', 'rejected']),
      answer: optionalCleanString(4000).optional(),
      isPublic: z.boolean().optional(),
    }),
  ]);

export const adminInviteCreateSchema = z.object({
  label: cleanString(2, 120),
  maxUses: z.number().int().min(1).max(100).optional().default(1),
  expiresInDays: z.number().int().min(1).max(365).optional().nullable(),
});

export const adminQueueQuerySchema = z.object({
  entity: z.enum(['inquiries', 'peer_notes', 'comments', 'suggestions']).optional(),
  status: z
    .enum(['pending', 'approved', 'rejected', 'new', 'read', 'replied', 'archived', 'spam'])
    .optional(),
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
});

export type ContactCreateInput = z.infer<typeof contactCreateSchema>;
export type CommentCreateInput = z.infer<typeof commentCreateSchema>;
export type NoteCreateInput = z.infer<typeof noteCreateSchema>;
export type SuggestionCreateInput = z.infer<typeof suggestionCreateSchema>;
export type AdminModerateInput = z.infer<typeof adminModerateSchema>;
export type AdminInviteCreateInput = z.infer<typeof adminInviteCreateSchema>;
export type AdminQueueQuery = z.infer<typeof adminQueueQuerySchema>;
