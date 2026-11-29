import { z } from 'zod';

/** Hosts that can only be this machine, as seen from the host or from inside Docker. */
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', 'host.docker.internal']);
const isLocalUrl = (url: string): boolean => LOCAL_HOSTS.has(new URL(url).hostname);

const originList = z
  .string({ error: 'is required (comma-separated list of allowed origins)' })
  .transform((raw) =>
    raw
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0),
  )
  .pipe(
    z
      .array(
        z.string().transform((value, ctx) => {
          try {
            const url = new URL(value);
            if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('protocol');
            return url.origin; // normalises trailing slashes, default ports, case
          } catch {
            ctx.addIssue({ code: 'custom', message: `"${value}" is not a valid http(s) URL` });
            return z.NEVER;
          }
        }),
      )
      .min(1, 'must contain at least one origin'),
  );

/** http(s) URL, trailing slashes stripped so `${url}/auth/v1` matches the token `iss` exactly. */
const httpUrl = z
  .string({ error: 'is required in production (e.g. https://<ref>.supabase.co)' })
  .transform((value, ctx) => {
    try {
      const url = new URL(value.trim());
      if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('protocol');
      if (url.search !== '' || url.hash !== '') throw new Error('query');
      return url.href.replace(/\/+$/, '');
    } catch {
      ctx.addIssue({ code: 'custom', message: `"${value}" is not a valid http(s) URL` });
      return z.NEVER;
    }
  });

export const envSchema = z
  .object({
    // Dev: `PORT=3001 npm run dev` runs the server on another port if 3000 is taken.
    PORT: z.coerce.number().int().min(0).max(65535).default(3000),
    HOST: z.string().min(1).default('0.0.0.0'),
    /**
     * Trust X-Forwarded-For (needed for correct `request.ip` and per-IP rate limits behind
     * Railway's proxy). Defaults to true in production only; set TRUST_PROXY=false to disable.
     */
    TRUST_PROXY: z
      .enum(['true', 'false'])
      .optional()
      .transform((v) => (v === undefined ? undefined : v === 'true')),
    WEB_ORIGIN: originList,
    REDIS_URL: z
      .string({ error: 'is required in production (e.g. redis://host:6379)' })
      .refine((v) => /^rediss?:\/\/\S+$/.test(v), 'must be a redis:// or rediss:// URL'),
    SUPABASE_URL: httpUrl,
    /** Optional override; defaults to `${SUPABASE_URL}/auth/v1/.well-known/jwks.json`. */
    SUPABASE_JWKS_URL: httpUrl.optional(),
    /**
     * Where the server reaches Supabase for database calls, when that differs from `SUPABASE_URL`
     * (which stays the token issuer). Defaults to `SUPABASE_URL`.
     */
    SUPABASE_API_URL: httpUrl.optional(),
    /**
     * Local Docker sandbox only (`npm run sandbox:up`): lets a production build use the local
     * Supabase stack over plain http, and refuses to boot if any Supabase URL is not local.
     * Never set it on a deployment.
     */
    LOCAL_SANDBOX: z.enum(['true', 'false']).optional(),
    /** Server-only secret. Required in production; without it the username routes answer 503. */
    SUPABASE_SERVICE_ROLE_KEY: z.string().trim().min(1).optional(),
    /** Error reporting (P68). Unset: nothing is ever sent. An unusable value is ignored. */
    SENTRY_DSN: z.string().trim().optional(),
    /** `true` sends one test error at boot, to check the DSN. */
    SENTRY_TEST: z.string().trim().optional(),
    /** Set by Render; names the release in error reports. */
    RENDER_GIT_COMMIT: z.string().trim().optional(),
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production' && !env.SUPABASE_SERVICE_ROLE_KEY) {
      ctx.addIssue({
        code: 'custom',
        path: ['SUPABASE_SERVICE_ROLE_KEY'],
        message: 'is required in production',
      });
    }
  });

type ParsedEnv = z.infer<typeof envSchema>;
/** Validated config; `SUPABASE_JWKS_URL` is always resolved. */
export type Env = Omit<ParsedEnv, 'SUPABASE_JWKS_URL' | 'TRUST_PROXY'> & {
  SUPABASE_JWKS_URL: string;
  TRUST_PROXY: boolean;
};

/** Parse and validate environment variables. Throws one error listing every problem. */
export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  // Treat empty strings as unset so `PORT=` falls back to the default instead of coercing to 0.
  const cleaned: Record<string, string | undefined> = {};
  for (const key of Object.keys(envSchema.shape)) {
    const value = source[key];
    cleaned[key] = value === undefined || value.trim() === '' ? undefined : value;
  }
  // Dev conveniences: the schema stays strict, so production still requires both values.
  // An invalid NODE_ENV falls through untouched and is reported by the schema.
  const nodeEnv = cleaned.NODE_ENV ?? 'development';
  if (nodeEnv === 'development') cleaned.WEB_ORIGIN ??= 'http://localhost:5173';
  if (nodeEnv === 'development' || nodeEnv === 'test')
    cleaned.REDIS_URL ??= 'redis://localhost:6379';
  if (nodeEnv === 'development' || nodeEnv === 'test')
    cleaned.SUPABASE_URL ??= 'http://127.0.0.1:54321';
  const result = envSchema.safeParse(cleaned);
  if (!result.success) {
    const lines = result.error.issues.map(
      (issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`,
    );
    throw new Error(`Invalid environment configuration:\n${lines.join('\n')}`);
  }
  const data = {
    ...result.data,
    TRUST_PROXY: result.data.TRUST_PROXY ?? result.data.NODE_ENV === 'production',
  };
  const jwksUrl = data.SUPABASE_JWKS_URL ?? `${data.SUPABASE_URL}/auth/v1/.well-known/jwks.json`;
  const invalid = (line: string) => new Error(`Invalid environment configuration:\n  - ${line}`);
  if (data.LOCAL_SANDBOX === 'true') {
    const urls = {
      SUPABASE_URL: data.SUPABASE_URL,
      SUPABASE_API_URL: data.SUPABASE_API_URL,
      SUPABASE_JWKS_URL: jwksUrl,
    };
    for (const [name, url] of Object.entries(urls)) {
      if (url !== undefined && !isLocalUrl(url)) {
        throw invalid(`${name}: must be a local address when LOCAL_SANDBOX=true`);
      }
    }
  } else if (data.NODE_ENV === 'production') {
    // Signing keys fetched over plain http could be swapped by a network attacker.
    if (!jwksUrl.startsWith('https://')) {
      throw invalid('SUPABASE_JWKS_URL: must be https in production');
    }
    // Database calls carry the service-role key: whichever URL they go to (db/supabase.ts).
    const [name, dbUrl] =
      data.SUPABASE_API_URL === undefined
        ? ['SUPABASE_URL', data.SUPABASE_URL]
        : ['SUPABASE_API_URL', data.SUPABASE_API_URL];
    if (!dbUrl.startsWith('https://')) {
      throw invalid(`${name}: must be https in production`);
    }
  }
  return { ...data, SUPABASE_JWKS_URL: jwksUrl };
}
