# Starknet Portfolio Agent

## Vision
- Exposer un endpoint d'agent qui prend une adresse Starknet et renvoie la valorisation du portefeuille (totale + détail par token).
- Séparer nettement la collecte des soldes on-chain, la récupération des prix et la mise en forme de la réponse agent.
- Faciliter l'extension (nouveaux indexeurs, nouvelles sources de prix, autres réseaux Starknet testnet/mainnet).

## Composants
1. **Entrypoint agent (`src/agent.ts`)**
   - Valide l'entrée (adresse Starknet) avec `zod`.
   - Orchestre les services `portfolioService` et retourne la réponse API.
2. **Service de portefeuille (`src/services/portfolio.ts`)**
   - Coordonne les lectures Starknet + pricing.
   - Normalise les balances (décimales, symboles) et calcule la valeur totale.
3. **Client Starknet (`src/clients/starknet.ts`)**
   - Wrap de `starknet.js` pour appeler le RPC.
   - Méthodes clés : `getEthBalance`, `getErc20Balances`, `getTokenMetadata`.
   - Conçu pour être testable en isolation (mock RPC provider).
4. **Module balances (`src/modules/starknetPortfolio.ts`)**
   - Logique métier pour récupérer les tokens détenus par une adresse (via calls multicall/`callContract`).
   - Retourne une liste structurée `{ tokenAddress, symbol, decimals, balanceRaw }`.
5. **Pricing (`src/services/pricing.ts`)**
   - Source principale : API Ekubo (pool/price tick).
   - Fallback éventuel : config statique ou autre price feed.
6. **Schemas & types (`src/types/portfolio.ts`)**
   - Définit les types partagés (BalanceEntry, TokenPrice, PortfolioResponse).

## Flux de données
1. L'agent reçoit `address`.
2. `portfolioService.fetchPortfolio(address)` appelle `starknetPortfolio.listHoldings(address)`.
3. Les balances sont enrichies avec `pricingService.getPrices(tokenAddresses)`.
4. Calcul d'une valuation totale (+ tri + formatage) renvoyée à l'agent.

## Tâches à court terme
- [ ] Installer les dépendances nécessaires (`starknet`, éventuels helpers Ekubo, libs de tests type `vitest`).
- [ ] Créer `src/modules/starknetPortfolio.ts` avec un client Starknet configuré (RPC via env `STARKNET_RPC_URL`).
- [ ] Implémenter une fonction `fetchAddressHoldings(address)` qui :
  - Valide l'adresse, normalise le prefixe `0x`.
  - Récupère ETH + ERC20 standard (utiliser `callContract` + ABI ERC20 `balanceOf/decimals/symbol`).
  - Retourne un tableau serialisable pour les tests.
- [ ] Écrire des tests unitaires ciblant ce module (mock RPC responses) pour l'adresse `0x00f39a…5918`.
- [ ] Définir un stub pour `pricingService` (renvoie 0 ou prix factices en attendant Ekubo).
- [ ] Mettre à jour l'entrypoint de l'agent pour exposer `get_portfolio` (entrée adresse, sortie valorisation).
- [ ] Ajouter la documentation `.env.example` listant `STARKNET_RPC_URL`, `EKUBO_API_URL`, etc.
- [ ] Préparer un script de vérification manuelle (`bun run agent --entry get_portfolio --address ...`).

## Points ouverts
- Choisir la stratégie Ekubo (lecture on-chain vs API publique) et définir le mapping tokenAddress → pool.
- Réfléchir à la pagination/limite du nombre de tokens (wallets actifs vs inactifs).
- Observabilité : logs structurés et métriques basiques pour les appels RPC/price feed.
