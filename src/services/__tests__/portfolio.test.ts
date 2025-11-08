import { describe, expect, it, mock } from "bun:test";

import {
  getPortfolioSnapshot,
  formatUnits,
  PortfolioSnapshot,
} from "../portfolio";
import type { TokenHolding } from "../../modules/starknetPortfolio";

const holdingsFixture: TokenHolding[] = [
  {
    address: "0x1",
    symbol: "AAA",
    name: "Alpha",
    decimals: 18,
    balance: 1234567890000000000n,
  },
  {
    address: "0x2",
    symbol: "BBB",
    name: "Beta",
    decimals: 6,
    balance: 1500000n,
  },
];

describe("formatUnits", () => {
  it("formats decimals correctly", () => {
    expect(formatUnits(1234567890000000000n, 18)).toBe("1.23456789");
    expect(formatUnits(1500000n, 6)).toBe("1.5");
    expect(formatUnits(1500000n, 0)).toBe("1500000");
  });
});

describe("getPortfolioSnapshot", () => {
  it("uses the provided dependencies for testing", async () => {
    const fetchHoldings = mock(async () => holdingsFixture);

    const snapshot = await getPortfolioSnapshot("0xabc", {
      deps: { fetchHoldings },
    });

    expect(fetchHoldings).toHaveBeenCalledWith("0xabc", {
      discoveryStrategy: "scraper",
      includeZeroBalances: false,
    });

    expect(snapshot.address).toBe("0xabc");
    expect(snapshot.tokens).toHaveLength(2);
    expect(snapshot.tokens[0].balanceFormatted).toBe("1.23456789");
    expect(snapshot.tokens[1].balanceFormatted).toBe("1.5");
    expect(snapshot.tokens[0].source).toBe("onchain");
    expect(snapshot.tokens[1].source).toBe("onchain");
    expect(snapshot.totalTokens).toBe(2);
  });
});
