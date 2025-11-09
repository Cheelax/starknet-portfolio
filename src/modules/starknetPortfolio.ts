import { RpcProvider, uint256, validateAndParseAddress, Call } from "starknet";
import { scrapeStarkscanPortfolio } from "../scrapers/starkscanPortfolio";

const DEFAULT_RPC_URL =
  process.env.STARKNET_RPC_URL ?? "https://starknet-mainnet.public.blastapi.io";

export type TokenMetadata = {
  address: string;
  symbol: string;
  decimals: number;
  name?: string;
};

export type TokenHolding = TokenMetadata & {
  balance: bigint;
};

export type FetchAddressHoldingsOptions = {
  provider?: ProviderLike;
  tokens?: TokenMetadata[];
  includeZeroBalances?: boolean;
  discoveryStrategy?: "tokenList" | "scraper";
};

type ProviderLike = {
  callContract: (call: Call) => Promise<string[]>;
};

export const DEFAULT_TOKEN_LIST: TokenMetadata[] = [
  {
    address: "0x049d36570d4e46f48e99674bd3fcc84644ddd6b96f7eebf",
    symbol: "ETH",
    decimals: 18,
    name: "Starknet ETH",
  },
  {
    address:
      "0x04718f5c1afcf7d3df18b2af13139c2aef06c9267c0328ca0ccb0a25f5f17f0b",
    symbol: "STRK",
    decimals: 18,
    name: "Starknet Token",
  },
];

let providerSingleton: RpcProvider | undefined;
let providerLikeSingleton: ProviderLike | undefined;
const tokenMetadataCache = new Map<string, TokenMetadata>();

function getProvider(): ProviderLike {
  if (!providerSingleton) {
    providerSingleton = new RpcProvider({ nodeUrl: DEFAULT_RPC_URL });
  }
  if (!providerLikeSingleton) {
    providerLikeSingleton = {
      callContract(call) {
        return providerSingleton!.callContract(call);
      },
    };
  }

  return providerLikeSingleton;
}

function normalizeAddress(address: string): string {
  try {
    return validateAndParseAddress(address);
  } catch (error) {
    throw new Error(`Adresse Starknet invalide: ${address}`);
  }
}

async function readTokenBalance(
  provider: ProviderLike,
  token: TokenMetadata,
  owner: string
): Promise<bigint> {
  try {
    const result = await provider.callContract({
      contractAddress: token.address,
      entrypoint: "balanceOf",
      calldata: [owner],
    });

    const [low = "0x0", high = "0x0"] = result ?? [];
    const asBN = uint256.uint256ToBN({ low, high });
    return BigInt(asBN.toString());
  } catch (error) {
    console.warn(`Impossible de lire le solde pour ${token.symbol}`, error);
    return 0n;
  }
}

async function fetchTokenDecimals(
  provider: ProviderLike,
  tokenAddress: string
): Promise<number | undefined> {
  try {
    const result = await provider.callContract({
      contractAddress: tokenAddress,
      entrypoint: "decimals",
      calldata: [],
    });
    const [rawDecimals] = result ?? [];
    if (!rawDecimals) {
      return undefined;
    }
    return Number(BigInt(rawDecimals));
  } catch (error) {
    console.warn(`Impossible de lire les décimales pour ${tokenAddress}`, error);
    return undefined;
  }
}

async function loadTokenMetadata(
  provider: ProviderLike,
  tokenAddress: string,
  fallbackSymbol: string,
  fallbackName?: string
): Promise<TokenMetadata> {
  const cached = tokenMetadataCache.get(tokenAddress);
  if (cached) {
    return cached;
  }

  const decimals =
    (await fetchTokenDecimals(provider, tokenAddress)) ?? DEFAULT_TOKEN_LIST[0].decimals;

  const metadata: TokenMetadata = {
    address: tokenAddress,
    symbol: fallbackSymbol || fallbackName || tokenAddress.slice(0, 6),
    name: fallbackName ?? fallbackSymbol,
    decimals,
  };

  tokenMetadataCache.set(tokenAddress, metadata);
  return metadata;
}

export async function fetchAddressHoldings(
  address: string,
  options: FetchAddressHoldingsOptions = {}
): Promise<TokenHolding[]> {
  const owner = normalizeAddress(address);
  const provider = options.provider ?? getProvider();
  const tokens = options.tokens ?? DEFAULT_TOKEN_LIST;
  const includeZeros = options.includeZeroBalances ?? false;
  const discovery = options.discoveryStrategy ?? "tokenList";

  if (discovery === "scraper") {
    return fetchScrapedHoldings(owner, {
      provider,
      includeZeroBalances: includeZeros,
    });
  }

  const balances = await Promise.all(
    tokens.map(async (token) => {
      const balance = await readTokenBalance(provider, token, owner);
      return { ...token, balance } satisfies TokenHolding;
    })
  );

  return includeZeros
    ? balances
    : balances.filter((entry) => entry.balance > 0n);
}

export type { ProviderLike };

async function fetchScrapedHoldings(
  owner: string,
  options: { provider: ProviderLike; includeZeroBalances: boolean }
): Promise<TokenHolding[]> {
  console.log(`[starkscan] scraping portfolio for ${owner}`);
  const scraped = await scrapeStarkscanPortfolio(owner);
  console.log(`[starkscan] scraped ${scraped.length} rows`);
  const provider = options.provider;

  const holdings = await Promise.all(
    scraped
      .filter((entry) => Boolean(entry.tokenAddress))
      .map(async (entry) => {
        const metadata = await loadTokenMetadata(
          provider,
          entry.tokenAddress as string,
          entry.symbol,
          entry.tokenLabel
        );
        const balance = await readTokenBalance(provider, metadata, owner);
        return { ...metadata, balance } satisfies TokenHolding;
      })
  );

  return options.includeZeroBalances
    ? holdings
    : holdings.filter((entry) => entry.balance > 0n);
}
