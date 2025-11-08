import { scrapeStarkscanPortfolio } from "../scrapers/starkscanPortfolio";

async function main() {
  const cliInput = process.argv.slice(2).join("").replace(/\s+/g, "");
  const address = cliInput || process.env.STARKNET_ADDRESS;
  if (!address) {
    console.error(
      "Usage: bun run src/tools/scrapeStarkscan.ts <starknet-address> (or set STARKNET_ADDRESS)"
    );
    process.exit(1);
  }

  console.log(`Scraping Starkscan portfolio for ${address} ...`);
  const rows = await scrapeStarkscanPortfolio(address);
  if (!rows.length) {
    console.log("Aucun token trouvé dans le tableau Portfolio.");
    return;
  }

  console.table(rows);
}

main().catch((error) => {
  console.error("Scraper failed", error);
  process.exit(1);
});
