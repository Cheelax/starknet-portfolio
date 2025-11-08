import type { BrowserContext } from "playwright";
import { chromium } from "playwright";

export type ScrapedTokenBalance = {
  symbol: string;
  tokenLabel: string;
  balance: string;
  tokenAddress?: string;
  tokenUrl?: string;
};

export type StarkscanScraperOptions = {
  headless?: boolean;
  timeoutMs?: number;
  address?: string;
};

const MOBILE_USER_AGENT =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15A372 Safari/604.1";

const BASE_URL = process.env.STARKSCAN_BASE_URL ?? "https://starkscan.co";

async function createStealthContext(
  headless: boolean
): Promise<{ context: BrowserContext; dispose: () => Promise<void> }> {
  const browser = await chromium.launch({ headless });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    userAgent: MOBILE_USER_AGENT,
  });

  await context.addInitScript(() => {
    Object.defineProperty(navigator, "webdriver", {
      get: () => undefined,
    });
  });

  return {
    context,
    dispose: async () => {
      await context.close();
      await browser.close();
    },
  };
}

export async function scrapeStarkscanPortfolio(
  address: string,
  options: StarkscanScraperOptions = {}
): Promise<ScrapedTokenBalance[]> {
  const targetAddress = options.address ?? address;
  const headless = options.headless ?? true;
  const timeout = options.timeoutMs ?? 60_000;

  if (!targetAddress) {
    throw new Error("A Starknet address is required to scrape Starkscan.");
  }

  const url = `${BASE_URL}/contract/${targetAddress}#portfolio`;

  const { context, dispose } = await createStealthContext(headless);
  const page = await context.newPage();

  try {
    const tokenResponsePromise = page.waitForResponse(
      (response) => {
        if (!response.url().includes("graphql")) {
          return false;
        }
        const body = response.request().postData();
        return body?.includes("TokenBalancesByOwnerAddress") ?? false;
      },
      { timeout }
    );

    await page.goto(url, { waitUntil: "domcontentloaded", timeout });

    const tokenResponse = await tokenResponsePromise;
    const payload = (await tokenResponse.json()) as any;
    const entries: any[] =
      payload?.data?.tokenBalancesByOwnerAddress ?? [];

    return entries.map((entry) => {
      const tokenLabel = entry.contract_token_identifier ?? "";
      const tokenAddress = entry.token_contract_address ?? undefined;
      const symbol = entry.contract_token_contract?.symbol ?? tokenLabel;
      const balance = entry.balance_display ?? "";
      const tokenUrl = tokenAddress
        ? `${BASE_URL}/token/${tokenAddress}`
        : undefined;

      return { symbol, tokenLabel, balance, tokenAddress, tokenUrl };
    });
  } finally {
    await dispose();
  }
}
