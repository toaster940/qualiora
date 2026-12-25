import { z } from 'zod';
const fields = z
  .strictObject({
    id: z.int(),
    price: z.number(),
    status: z.string(),
    bedrooms: z.int(),
    city: z.string(),
    total: z.int(),
    error: z.string(),
  })
  .partial();
const step = z
  .strictObject({
    path: z
      .string()
      .max(200)
      .regex(/^\/v1\/listings(?:\/\d+(?:\/status)?|\?[a-zA-Z0-9=&-]+)?$/),
    update: z.string().max(30).optional(),
    code: z.int().min(200).max(499),
    body: fields.extend({ items: z.array(fields).max(20).optional() }).optional(),
  })
  .refine((s) => s.path.endsWith('/status') === (s.update !== undefined));
export const scenarios = z
  .array(
    z.strictObject({
      title: z.string().min(1).max(140),
      category: z.enum(['positive', 'negative', 'boundary', 'integration']),
      steps: z.array(step).min(1).max(5),
    }),
  )
  .min(1)
  .max(16);
export type Scenario = z.infer<typeof scenarios>[number];
