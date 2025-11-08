import { z } from "zod";
import { createAgentApp, AgentKitConfig } from "@lucid-agents/agent-kit";

import { getPortfolioSnapshot } from "./services/portfolio";

const disablePayments =
  process.env.DISABLE_PAYMENTS === "true" ||
  process.env.NODE_ENV === "development";

const configOverrides: AgentKitConfig = disablePayments
  ? {}
  : {
      payments: {
        facilitatorUrl:
          (process.env.FACILITATOR_URL as `https://${string}`) ??
          "https://facilitator.daydreams.systems",
        payTo:
          (process.env.PAY_TO as `0x${string}`) ??
          "0xb308ed39d67D0d4BAe5BC2FAEF60c66BBb6AE429",
        network: (process.env.NETWORK as string) ?? "base",
        defaultPrice: process.env.DEFAULT_PRICE ?? "0.1",
      },
    };

if (disablePayments) {
  console.warn("[agent] Payments disabled for local debugging.");
}

const { app, addEntrypoint } = createAgentApp(
  {
    name: "starknet-portfolio-agent",
    version: "0.1.0",
    description: "Return Starknet portfolio holdings discovered via Starkscan.",
  },
  {
    config: configOverrides,
  }
);

const inputSchema = z.object({
  address: z
    .string()
    .min(1, { message: "Provide a Starknet address." })
    .describe("Starknet wallet or contract address to inspect."),
  includeZeroBalances: z
    .boolean()
    .optional()
    .describe("Include tokens with zero balance in the response."),
});

const tokenSchema = z.object({
  address: z.string(),
  symbol: z.string(),
  name: z.string().optional(),
  decimals: z.number(),
  balance: z.string(),
  balanceFormatted: z.string(),
});

const outputSchema = z.object({
  address: z.string(),
  tokens: z.array(tokenSchema),
  totalTokens: z.number(),
  generatedAt: z.string(),
});

addEntrypoint({
  key: "get_portfolio",
  description: "Retourne la liste des tokens détectés via Starkscan pour une adresse Starknet.",
  input: inputSchema,
  output: outputSchema,
  async handler(ctx) {
    const snapshot = await getPortfolioSnapshot(ctx.input.address, {
      includeZeroBalances: ctx.input.includeZeroBalances,
    });

    return {
      output: snapshot,
    };
  },
});

export { app };
