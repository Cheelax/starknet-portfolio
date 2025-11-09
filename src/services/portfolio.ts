import { fetchAddressHoldings, TokenHolding } from "../modules/starknetPortfolio";
import { scrapeStarkscanPortfolio } from "../scrapers/starkscanPortfolio";
import { enrichTokenPrices } from "./pricing";

export type PortfolioTokenView = {
  address: string;
  symbol: string;
  name?: string;
  decimals: number;
  balance: string; // raw bigint as string, or scraped fallback
  balanceFormatted: string; // human readable string
  tokenUrl?: string;
  source: "onchain" | "scraper";
  priceUsd?: number | null;
  valueUsd?: number | null;
};

export type PortfolioSnapshot = {
  address: string;
  tokens: PortfolioTokenView[];
  totalTokens: number;
  totalValueUsd: number | null;
  generatedAt: string;
};

type PortfolioDeps = {
  fetchHoldings: typeof fetchAddressHoldings;
};

const defaultDeps: PortfolioDeps = {
  fetchHoldings: fetchAddressHoldings,
};

const debugEnabled = process.env.PORTFOLIO_DEBUG === "true";
const preferScraperOnly = true;
const debugLog = (...args: any[]) => {
  if (debugEnabled) {
    console.log("[portfolio]", ...args);
  }
};

export type PortfolioOptions = {
  includeZeroBalances?: boolean;
  deps?: Partial<PortfolioDeps>;
};

export async function getPortfolioSnapshot(
  address: string,
  options: PortfolioOptions = {}
): Promise<PortfolioSnapshot> {
  const includeZeros = options.includeZeroBalances ?? false;
  const deps: PortfolioDeps = {
    ...defaultDeps,
    ...options.deps,
  };

  debugLog("Fetching snapshot", { address, includeZeros, preferScraperOnly });

  if (preferScraperOnly) {
    const tokens = await getTokensFromScraper(address, includeZeros);
    await enrichTokenPrices(tokens);
    return snapshotFromTokens(address, tokens);
  }

  let holdings: TokenHolding[];
  try {
    holdings = await deps.fetchHoldings(address, {
      discoveryStrategy: "scraper",
      includeZeroBalances: includeZeros,
    });
  } catch (error) {
    console.error(
      "[portfolio] fetchHoldings failed, falling back to scraped balances",
      error
    );
    const tokens = await getTokensFromScraper(address, includeZeros);
    await enrichTokenPrices(tokens);
    return snapshotFromTokens(address, tokens);
  }

  const tokens = holdings.map((holding) => normalizeHolding(holding));
  await enrichTokenPrices(tokens);
  debugLog("Fetched", tokens.length, "tokens");

  return snapshotFromTokens(address, tokens);
}

async function getTokensFromScraper(
  address: string,
  includeZeros: boolean
): Promise<PortfolioTokenView[]> {
  const scraped = await scrapeStarkscanPortfolio(address);
  const tokens = scraped
    .filter((entry) => {
      if (includeZeros) return true;
      const numeric = parseScrapedBalance(entry.balance);
      return numeric !== 0;
    })
    .map((entry) => {
      const balance = sanitizeScrapedBalance(entry.balance);
      return {
        address: entry.tokenAddress ?? entry.symbol ?? entry.tokenLabel ?? "unknown",
        symbol: entry.symbol || entry.tokenLabel || "?",
        name: entry.tokenLabel,
        decimals: 0,
        balance,
        balanceFormatted: balance,
        tokenUrl: entry.tokenUrl,
        source: "scraper" as const,
      } satisfies PortfolioTokenView;
    });
  debugLog("Scraper tokens", tokens.length);
  return tokens;
}

function parseScrapedBalance(raw?: string): number {
  if (!raw) return 0;
  const cleaned = raw.replace(/,/g, "").trim();
  const numeric = Number(cleaned);
  return Number.isNaN(numeric) ? 0 : numeric;
}

function sanitizeScrapedBalance(raw?: string): string {
  if (!raw) return "0";
  return raw.replace(/,/g, "").trim();
}

function snapshotFromTokens(
  address: string,
  tokens: PortfolioTokenView[]
): PortfolioSnapshot {
  return {
    address,
    tokens,
    totalTokens: tokens.length,
    totalValueUsd: computeTotalValue(tokens),
    generatedAt: new Date().toISOString(),
  };
}

function computeTotalValue(tokens: PortfolioTokenView[]): number | null {
  const values = tokens
    .map((token) => token.valueUsd)
    .filter((value): value is number => typeof value === "number" && Number.isFinite(value));
  if (!values.length) {
    return null;
  }
  const total = values.reduce((sum, value) => sum + value, 0);
  return Number.isFinite(total) ? total : null;
}

function normalizeHolding(holding: TokenHolding): PortfolioTokenView {
  const balance = holding.balance.toString();
  return {
    address: holding.address,
    symbol: holding.symbol,
    name: holding.name,
    decimals: holding.decimals,
    balance,
    balanceFormatted: formatUnits(holding.balance, holding.decimals),
    source: "onchain",
  };
}

function formatUnits(value: bigint, decimals: number): string {
  if (decimals === 0) {
    return value.toString();
  }

  const base = BigInt(10) ** BigInt(decimals);
  const whole = value / base;
  const fraction = value % base;
  if (fraction === 0n) {
    return whole.toString();
  }

  const fractionStr = fraction
    .toString()
    .padStart(decimals, "0")
    .replace(/0+$/, "");

  return `${whole.toString()}.${fractionStr}`;
}

export { formatUnits };
