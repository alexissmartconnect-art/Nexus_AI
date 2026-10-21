import { z } from 'zod';

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  APP_API_KEY: z.string().min(16).optional(),
  ENABLE_DEV_BYPASS: z.enum(['true', 'false']).default('false'),
  ALLOW_SERVER_KEY_FALLBACK: z.enum(['true', 'false']).default('false'),
  ALLOWED_ORIGINS: z.string().optional(),
  JSON_LIMIT: z.string().default('2mb'),
  MEDIA_JSON_LIMIT: z.string().default('30mb'),
  RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(120),
  GEMINI_API_KEY: z.string().optional(),
  OPENROUTER_API_KEY: z.string().optional(),
  OPENAI_API_KEY: z.string().optional(),
  ANTHROPIC_API_KEY: z.string().optional(),
  DEEPSEEK_API_KEY: z.string().optional(),
  MISTRAL_API_KEY: z.string().optional(),
  GROQ_API_KEY: z.string().optional(),
  QWEN_API_KEY: z.string().optional(),
  DASHSCOPE_API_KEY: z.string().optional(),
  AGNES_API_KEY: z.string().optional(),
  MINIMAX_API_KEY: z.string().optional(),
  KREA_API_KEY: z.string().optional(),
  WEBHOOK_SECRET: z.string().optional(),
  WHATSAPP_VERIFY_TOKEN: z.string().default('cockpit_ai_whatsapp_token'),
  ADMIN_EMAILS: z.string().optional(),
});

export type Env = z.infer<typeof EnvSchema>;
let cached: Env | null = null;

export function loadEnv(): Env {
  if (cached) return cached;
  const parsed = EnvSchema.safeParse(process.env);
  if (!parsed.success) {
    console.error('[FATAL] Invalid environment configuration:', JSON.stringify(parsed.error.flatten().fieldErrors, null, 2));
    process.exit(1);
  }
  cached = parsed.data;
  return cached;
}
