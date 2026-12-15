export interface Prices {
  [model: string]: { in?: number; out?: number };
}

export interface AppVersionInfo {
  /** url: the Google Play / App Store page (or the APK link before the store listing is live). */
  android: { latest: string; minimum: string; url: string };
  ios: { latest: string; minimum: string; url: string };
  web: { latest: string };
}

export interface Config {
  chat_model: string;
  backup_model: string;
  embed_model: string;
  speech_model: string;
  /** Cloudflare AI Gateway that pays with the prepaid AI credits. '' = call Workers AI directly. */
  ai_gateway_id: string;
  daily_cap_usd: number;
  /** One-time budget for work made in advance. Set by the owner after approving the cost. */
  one_time_budget_usd: number;
  arl_mode: 'off' | 'shadow' | 'active';
  arl_timeout_ms: number;
  match_threshold: number;
  search_high: number;
  search_low: number;
  chat_per_minute: number;
  chat_per_day: number;
  ip_per_minute: number;
  max_answer_words: number;
  prices: Prices;
  app_version: AppVersionInfo;
}

export const DEFAULT_CONFIG: Config = {
  // DeepSeek V4.1 Flash: much more accurate than Gemma 4 on real student questions (test of 15 Dec 2026,
  // Urdu included), about $0.002 an answer. Gemma 4 is the backup. Thinking is set per call in ai/workers.ts.
  chat_model: '@cf/deepseek-ai/deepseek-v4.1-flash-1214',
  backup_model: '@cf/google/gemma-4-26b-a4b-it',
  embed_model: '@cf/baai/bge-m3',
  speech_model: '@cf/openai/whisper-large-v3-turbo',
  ai_gateway_id: '',
  daily_cap_usd: 2.95,
  one_time_budget_usd: 0,
  arl_mode: 'shadow',
  arl_timeout_ms: 2500,
  match_threshold: 0.9,
  search_high: 0.55,
  search_low: 0.38,
  chat_per_minute: 8,
  chat_per_day: 200,
  ip_per_minute: 300,
  max_answer_words: 250,
  prices: {
    '@cf/qwen/qwen3-30b-a3b-fp8': { in: 0.051, out: 0.335 },
    '@cf/google/gemma-4-26b-a4b-it': { in: 0.1, out: 0.3 },
    '@cf/openai/gpt-oss-20b': { in: 0.2, out: 0.3 },
    '@cf/zai-org/glm-4.7-flash': { in: 0.0605, out: 0.4 },
    '@cf/deepseek-ai/deepseek-v4.1-flash-1214': { in: 0.3, out: 1.2 },
    '@cf/baai/bge-m3': { in: 0.012, out: 0 },
    // speech: USD per audio minute (check against Cloudflare's price page)
    '@cf/openai/whisper-large-v3-turbo': { in: 0.00051, out: 0 },
  },
  app_version: {
    android: { latest: '1.0.0', minimum: '1.0.0', url: '' },
    ios: { latest: '1.0.0', minimum: '1.0.0', url: '' },
    web: { latest: '1.0.0' },
  },
};

/** AI Gateway names: lowercase letters, digits and dashes. */
export const GATEWAY_ID_RE = /^$|^[a-z0-9][a-z0-9-]{0,63}$/;

/** The spending cap can never be set above this, whatever is in the database. */
export const HARD_MAX_DAILY_USD = 2.95;

let cache: { at: number; cfg: Config } | null = null;
const TTL_MS = 60_000;

export async function loadConfig(db: D1Database, now = Date.now()): Promise<Config> {
  if (cache && now - cache.at < TTL_MS) return cache.cfg;
  const cfg: Config = structuredClone(DEFAULT_CONFIG);
  const { results } = await db.prepare('SELECT key, value FROM config').all<{ key: string; value: string }>();
  for (const row of results) {
    if (!(row.key in cfg)) continue;
    try {
      (cfg as unknown as Record<string, unknown>)[row.key] = JSON.parse(row.value);
    } catch {
      /* keep default for a broken value */
    }
  }
  cfg.daily_cap_usd = Math.min(Number(cfg.daily_cap_usd) || 0, HARD_MAX_DAILY_USD);
  if (typeof cfg.ai_gateway_id !== 'string' || !GATEWAY_ID_RE.test(cfg.ai_gateway_id)) cfg.ai_gateway_id = '';
  cache = { at: now, cfg };
  return cfg;
}

export function clearConfigCache(): void {
  cache = null;
}
