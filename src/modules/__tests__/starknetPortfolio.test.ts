import { describe, expect, it } from "bun:test";
import { uint256, Call } from "starknet";

import {
  fetchAddressHoldings,
  TokenMetadata,
  ProviderLike,
} from "../starknetPortfolio";

class MockProvider implements ProviderLike {
  constructor(private readonly balances: Record<string, bigint>) {}

  async callContract(call: Call) {
    const balance = this.balances[call.contractAddress] ?? 0n;
    const { low, high } = uint256.bnToUint256(balance);
    return [low as string, high as string];
  }
}

describe("fetchAddressHoldings", () => {
  const tokens: TokenMetadata[] = [
    { address: "0x1", symbol: "AAA", decimals: 18 },
    { address: "0x2", symbol: "BBB", decimals: 6 },
    { address: "0x3", symbol: "CCC", decimals: 18 },
  ];

  it("retourne uniquement les tokens avec solde non nul par défaut", async () => {
    const provider = new MockProvider({
      "0x1": 100n,
      "0x2": 0n,
      "0x3": 42n,
    });

    const holdings = await fetchAddressHoldings(
      "0x00f39aa3ceb7b253c7a39c79cf6a521182e8d97a51aa82d77e7caac4aa359918",
      { provider, tokens }
    );

    console.log("Holdings (non-zero only)", holdings);

    expect(holdings).toHaveLength(2);
    expect(holdings.map((h) => h.symbol)).toEqual(["AAA", "CCC"]);
    expect(holdings[0].balance).toBe(100n);
  });

  it("peut inclure les soldes nuls si demandé", async () => {
    const provider = new MockProvider({ "0x2": 0n });

    const holdings = await fetchAddressHoldings(
      "0x00f39aa3ceb7b253c7a39c79cf6a521182e8d97a51aa82d77e7caac4aa359918",
      { provider, tokens, includeZeroBalances: true }
    );

    expect(holdings).toHaveLength(3);
    expect(holdings.find((h) => h.symbol === "BBB")?.balance).toBe(0n);
  });

  it("rejette les adresses invalides", async () => {
    const provider = new MockProvider({});
    await expect(
      fetchAddressHoldings("not-an-address", { provider, tokens })
    ).rejects.toThrow();
  });
});
