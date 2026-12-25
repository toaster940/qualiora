import 'dotenv/config';
import { z } from 'zod';

import { target } from './target.js';
const parsed = z
  .object({
    PORT: z.coerce.number().int().min(1024).max(65535).default(4173),
    BASE_URL: z.string().optional(),
    TEST_ENV: z.string().default('local'),
    OPENAI_API_KEY: z.string().optional(),
    OPENAI_MODEL: z.string().default('gpt-6.1-sol'),
    AGENT_MAX_STEPS: z.coerce.number().int().min(1).max(20).default(8),
  })
  .parse(process.env);

export const env = { ...parsed, BASE_URL: target(parsed.TEST_ENV, parsed.BASE_URL, parsed.PORT) };
