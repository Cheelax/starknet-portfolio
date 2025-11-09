import { PortfolioTokenView } from "./portfolio";

const EKUBO_BASE_URL =
  process.env.EKUBO_API_BASE ?? "https://starknet-mainnet-api.ekubo.org";
const DEFAULT_QUOTE = process.env.PRICING_QUOTE ?? "USDC";
const PRICE_INTERVAL = Number(process.env.PRICING_INTERVAL ?? 3600);
const CACHE_TTL_MS = Number(process.env.PRICING_CACHE_TTL_MS ?? 60_000);
const TOKEN_LIST_TTL_MS = Number(process.env.PRICING_TOKENLIST_TTL_MS ?? 5 * 60_000);

const debugEnabled = process.env.PORTFOLIO_DEBUG === "true";
const debugLog = (...args: any[]) => debugEnabled && console.log("[pricing]", ...args);

interface TokenInfo {
  symbol?: string;
  name?: string;
  decimals?: number;
  l2_token_address: string;
}

type CachedToken = TokenInfo & { address: string };
type ResolvedToken = { identifier: string; info?: CachedToken };

type TokenDirectory = {
  expiresAt: number;
  byAddress: Map<string, CachedToken>;
  bySymbol: Map<string, CachedToken>;
};

let tokenDirectoryCache: TokenDirectory | null = null;
const priceCache = new Map<string, { priceUsd: number; expiresAt: number }>();

export async function enrichTokenPrices(tokens: PortfolioTokenView[]) {
  const quoteResolved = await resolveToken(DEFAULT_QUOTE);
  if (!quoteResolved) {
    debugLog("Unable to resolve quote token", DEFAULT_QUOTE);
    return;
  }

  await Promise.all(
    tokens.map(async (token) => {
      const baseResolved = await resolveToken(
        token.address !== "unknown" ? token.address : token.symbol ?? ""
      );

      if (!baseResolved) {
        token.priceUsd = null;
        token.valueUsd = null;
        return;
      }

      const numericBalance = computeNumericBalance(token, baseResolved.info?.decimals);

      const price = await fetchPrice(baseResolved.identifier, quoteResolved.identifier);
      if (price != null) {
        token.priceUsd = price;
        token.valueUsd = numericBalance != null ? numericBalance * price : null;
      } else {
        token.priceUsd = null;
        token.valueUsd = null;
      }
    })
  );
}

export async function getTokenPrice(
  token: string,
  quote = DEFAULT_QUOTE
): Promise<number | null> {
  const baseResolved = await resolveToken(token);
  const quoteResolved = await resolveToken(quote);

  if (!baseResolved || !quoteResolved) {
    throw new Error("Token or quote symbol/address invalid");
  }

  return fetchPrice(baseResolved.identifier, quoteResolved.identifier);
}

async function fetchPrice(base: string, quote: string): Promise<number | null> {
  if (base.toLowerCase() === quote.toLowerCase()) {
    return 1;
  }

  const cacheKey = `${base.toLowerCase()}-${quote.toLowerCase()}`;
  const cached = priceCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.priceUsd;
  }

  const url = `${EKUBO_BASE_URL}/price/${base}/${quote}/history?interval=${PRICE_INTERVAL}`;
  try {
    const response = await fetch(url);
    if (!response.ok) {
      console.warn(`[pricing] Ekubo ${response.status} for ${base}/${quote}`);
      return null;
    }

    const payload = await response.json();
    const series = Array.isArray(payload?.data) ? payload.data : [];
    const last = series.at(-1);
    const price = toNumber(last?.vwap ?? last?.price ?? last?.close ?? null);

    if (price != null) {
      priceCache.set(cacheKey, {
        priceUsd: price,
        expiresAt: Date.now() + CACHE_TTL_MS,
      });
      return price;
    }
  } catch (error) {
    console.warn(`[pricing] Failed to fetch price for ${base}/${quote}`, error);
  }

  return null;
}

async function resolveToken(input: string): Promise<ResolvedToken | null> {
  const normalized = normalizeTokenInput(input);
  if (!normalized) return null;

  const directory = await getTokenDirectory();

  if (isHex(normalized)) {
    const entry = directory.byAddress.get(normalized);
    return { identifier: normalized, info: entry };
  }

  const entry = directory.bySymbol.get(normalized);
  if (entry) {
    return { identifier: entry.address, info: entry };
  }

  return { identifier: normalized };
}

async function getTokenDirectory(): Promise<TokenDirectory> {
  if (tokenDirectoryCache && tokenDirectoryCache.expiresAt > Date.now()) {
    return tokenDirectoryCache;
  }

  try {
    const response = await fetch(`${EKUBO_BASE_URL}/tokens`);
    if (!response.ok) {
      throw new Error(`Ekubo tokens ${response.status}`);
    }

    const list: TokenInfo[] = await response.json();
    const byAddress = new Map<string, CachedToken>();
    const bySymbol = new Map<string, CachedToken>();

    for (const token of list) {
      const address = formatHex(token.l2_token_address);
      if (!address) continue;
      const record: CachedToken = { ...token, address };
      byAddress.set(address, record);
      const symbol = token.symbol?.toUpperCase();
      if (symbol) {
        bySymbol.set(symbol, record);
      }
    }

    tokenDirectoryCache = {
      expiresAt: Date.now() + TOKEN_LIST_TTL_MS,
      byAddress,
      bySymbol,
    };
  } catch (error) {
    console.warn("[pricing] Failed to fetch Ekubo token list", error);
    if (!tokenDirectoryCache) {
      tokenDirectoryCache = {
        expiresAt: 0,
        byAddress: new Map(),
        bySymbol: new Map(),
      };
    }
  }

  return tokenDirectoryCache!;
}

function computeNumericBalance(
  token: PortfolioTokenView,
  decimals?: number
): number | null {
  const sanitized = token.balance.replace(/,/g, "").trim();
  if (!sanitized) {
    token.balanceFormatted = "0";
    return 0;
  }

  if (token.source !== "scraper") {
    const numeric = Number(token.balanceFormatted.replace(/,/g, ""));
    return Number.isNaN(numeric) ? null : numeric;
  }

  if (sanitized.includes(".")) {
    const numeric = Number(sanitized);
    token.balanceFormatted = sanitized;
    return Number.isNaN(numeric) ? null : numeric;
  }

  if (decimals == null) {
    const numeric = Number(sanitized);
    token.balanceFormatted = sanitized;
    return Number.isNaN(numeric) ? null : numeric;
  }

  const formatted = humanizeIntegerWithDecimals(sanitized, decimals);
  token.balanceFormatted = formatted;
  token.decimals = decimals;
  const numeric = Number(formatted);
  return Number.isNaN(numeric) ? null : numeric;
}

function humanizeIntegerWithDecimals(valueStr: string, decimals: number): string {
  let value: bigint;
  try {
    value = BigInt(valueStr);
  } catch {
    return valueStr;
  }

  if (decimals === 0) {
    return value.toString();
  }

  const divisor = 10n ** BigInt(decimals);
  const whole = value / divisor;
  const fraction = value % divisor;
  if (fraction === 0n) {
    return whole.toString();
  }
  const fractionStr = fraction
    .toString()
    .padStart(decimals, "0")
    .replace(/0+$/, "");
  return fractionStr ? `${whole.toString()}.${fractionStr}` : whole.toString();
}

function normalizeTokenInput(value: string | undefined | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("0x")) {
    return formatHex(trimmed);
  }
  return trimmed.toUpperCase();
}

function formatHex(value?: string | null): string | null {
  if (!value) return null;
  const normalized = value.startsWith("0x") ? value : `0x${value}`;
  if (!/^0x[a-f0-9]+$/i.test(normalized)) {
    return null;
  }
  return normalized.toLowerCase();
}

function isHex(value: string) {
  return /^0x[a-f0-9]+$/i.test(value);
}

function toNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string") {
    const numeric = Number(value);
    return Number.isNaN(numeric) ? null : numeric;
  }
  return null;
}
