import { z } from "zod";
import { createAgentApp, AgentKitConfig } from "@lucid-agents/agent-kit";

import { getPortfolioSnapshot } from "./services/portfolio";
import { getTokenPrice } from "./services/pricing";

const disablePayments =
  process.env.DISABLE_PAYMENTS === "true" ||
  process.env.NODE_ENV === "development";

type PaymentConfig = NonNullable<AgentKitConfig["payments"]>;
type PaymentNetwork = PaymentConfig extends { network?: infer N }
  ? N
  : never;

const paymentNetwork: PaymentNetwork = (
  (process.env.NETWORK as PaymentNetwork) ?? "base"
) as PaymentNetwork;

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
        network: paymentNetwork,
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
  tokenUrl: z.string().optional(),
  source: z.enum(["onchain", "scraper"]),
  priceUsd: z.number().nullable().optional(),
  valueUsd: z.number().nullable().optional(),
});

const outputSchema = z.object({
  address: z.string(),
  tokens: z.array(tokenSchema),
  totalTokens: z.number(),
  totalValueUsd: z.number().nullable(),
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

const priceInputSchema = z.object({
  token: z
    .string()
    .min(1)
    .describe("Token address (0x) ou symbole Ekubo."),
  quote: z
    .string()
    .optional()
    .describe("Symbole quote (par défaut USDC)."),
});

const priceOutputSchema = z.object({
  token: z.string(),
  quote: z.string(),
  priceUsd: z.number().nullable(),
});

addEntrypoint({
  key: "get_token_price",
  description: "Retourne le prix Ekubo (VWAP) pour un token donné.",
  input: priceInputSchema,
  output: priceOutputSchema,
  async handler(ctx) {
    const quote = ctx.input.quote ?? "USDC";
    const price = await getTokenPrice(ctx.input.token, quote);
    return {
      output: {
        token: ctx.input.token,
        quote,
        priceUsd: price,
      },
    };
  },
});

export { app };
