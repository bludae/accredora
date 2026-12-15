import { z } from 'zod';

export const safeIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(128)
  .regex(/^[a-zA-Z0-9_\-]+$/, 'Identifier must contain only alphanumeric, underscore, or hyphen characters.');

export const classifyRequestSchema = z.object({
  title: z.string().trim().max(240).optional().default(''),
  fileName: z.string().trim().max(240).optional().default(''),
  contentExcerpt: z.string().trim().max(12000).optional().default(''),
  department: z.string().trim().max(120).optional().default(''),
  sensitivity: z.enum(['standard', 'confidential']).optional().default('standard'),
  criteria: z
    .array(
      z.object({
        id: safeIdSchema,
        code: z.string().trim().min(1).max(32),
        standardTitle: z.string().trim().min(1).max(160),
        title: z.string().trim().min(1).max(200),
        description: z.string().trim().min(1).max(1500),
        department: z.string().trim().min(1).max(120),
      })
    )
    .min(1, 'At least one accreditation criterion is required.')
    .max(50, 'At most 50 criteria can be evaluated per request.'),
});

export const generateDocumentRequestSchema = z.object({
  documentType: z.enum([
    'self_assessment',
    'criterion_narrative',
    'gap_remediation',
    'executive_summary',
  ]),
  standardId: z.string().trim().min(1).max(64).optional(),
  standardTitle: z.string().trim().min(2).max(200),
  institutionName: z.string().trim().min(2).max(160).optional().default('Meridian University'),
  cycleName: z.string().trim().min(2).max(160).optional().default('2026–2027 Comprehensive Reaffirmation'),
  accreditingBody: z.string().trim().min(2).max(160).optional().default('Higher Learning Commission (HLC)'),
  additionalInstructions: z.string().trim().max(1000).optional().default(''),
  evidenceIds: z.array(safeIdSchema).max(60).optional(),
  // Optional fallback metadata only used when Firestore is not reachable in local/demo mode;
  // server always prefers authoritative Firestore records when available.
  criteria: z
    .array(
      z.object({
        code: z.string().trim().min(1).max(32),
        title: z.string().trim().min(1).max(200),
        description: z.string().trim().min(1).max(1500),
        requiredCount: z.number().int().min(1).max(50),
        verifiedCount: z.number().int().min(0).max(500),
      })
    )
    .max(50)
    .optional()
    .default([]),
});

export const roleUpdateRequestSchema = z.object({
  targetUid: safeIdSchema,
  role: z.enum(['admin', 'staff', 'reviewer']).optional(),
  approvalStatus: z.enum(['pending', 'approved', 'rejected']).optional(),
});

export const submissionTransitionSchema = z.object({
  targetStatus: z.enum(['draft', 'in_review', 'locked', 'submitted']),
});
