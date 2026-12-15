# Arkade Wallet (Redesign)

A self-custodial Bitcoin Progressive Web App built on the open-source [Arkade](https://github.com/arkade-os/arkd) protocol. Maintained on the **`wallet-redesign`** (`upstream/wallet-redesign`) branch as the upstream-ready UI/UX redesign and architecture track on top of [`arkade-os/wallet`](https://github.com/arkade-os/wallet) v16 (`@arkade-os/sdk@0.5.21`, `@arkade-os/swap@0.1.23`), without experimental PoC verticals.

> Looking for the experimental PoC build with the unified Arbitrum USDC account, **Borrow dollars** (NCL V1), **Predict**, and **Earn & Protect**? See the [`wallet-poc`](https://github.com/brg444/wallet/tree/wallet-poc) branch.

<p align="center">
  <table>
    <tr>
      <td align="center" width="25%">
        <img src="./mockup/onboarding.png" alt="Passkey-first Onboarding" width="200" /><br />
        <sub><strong>Onboarding</strong></sub>
      </td>
      <td align="center" width="25%">
        <img src="./mockup/home-light.png" alt="Portfolio Home (Light)" width="200" /><br />
        <sub><strong>Home (Light)</strong></sub>
      </td>
      <td align="center" width="25%">
        <img src="./mockup/home-dark.png" alt="Portfolio Home (Dark)" width="200" /><br />
        <sub><strong>Home (Dark)</strong></sub>
      </td>
      <td align="center" width="25%">
        <img src="./mockup/bitcoin.png" alt="Bitcoin Account" width="200" /><br />
        <sub><strong>Bitcoin Account</strong></sub>
      </td>
    </tr>
  </table>
</p>

<p align="center">
  <img src="./mockup/desktop-home.png" alt="Responsive desktop wallet shell" width="780" /><br />
  <sub><strong>Desktop Shell</strong></sub>
</p>

## What's Changed in This Track

- **Tactile Design System & Modular CSS** — Light and dark themes driven by shared finish tokens (`src/tokens.css`, `src/app.css`, modular `src/styles/*.css`), tactile button and sheet system, `Glyph` icon set, and `Figure` / `QuietZeros` numeric typography.
- **Passkey-First Onboarding** (`src/screens/Init/Init.tsx`) — Streamlined passkey creation and login with explicit PRF fallback confirmation (never silent fallback) plus an **Other options** sheet for mnemonic/private-key wallets.
- **Phone Home & Holding-First Account Pages** — Left-aligned balance hero with tap-to-toggle currency (`balanceLead`) and hold-to-hide privacy, Scan/Activity/Settings header bar, rounded Accounts card with neutral Swap action, **Recent activity** card (`HomeRecent`), Contacts moved to Send and Settings, and redesigned Bitcoin & currency account pages (holding leads, Receive/Send/Swap in one row, Price/Activity tabs above chart, period change labels, range tabs below chart, backing facts).
- **Native Desktop Shell** — Persistent sidebar (`DesktopWalletShell`), desktop onboarding (`DesktopOnboard`), single-column Home with portfolio `BalanceChart`, `ActivityDesk`, and overlay panels for Send and Receive.
- **Boot Performance, Security & Strict Quality Gates** — `LazyMotion`, dynamic `es`/`pt` locale loading, lazy-split routes, split BIP-39 wordlists (`mnemonicStorage.ts`), launch URL scrubbing, iOS 26 PWA viewport/cache hardening, decomposed Swap/Send/Receive screens, zero explicit `any` strict lint, `knip` dead-code gate, `check:arch` cycle/layer gate, and `csp:check` SHA-256 parity.

## Architecture & Quality Gates

| Command | What it enforces |
| --- | --- |
| `pnpm typecheck` | Zero TypeScript errors (`tsc --noEmit`) |
| `pnpm lint` | Zero ESLint errors or warnings (zero explicit `any`, strict hook rules) |
| `pnpm format:check` | Prettier code style across `src/` |
| `pnpm check:arch` | Zero circular dependencies, strict layer boundaries, zero unreachable prod files |
| `pnpm run knip` | Zero unused files, dependencies, or production exports |
| `pnpm csp:check` | `index.html` inline bootstrap SHA-256 hash parity with `public/_headers` and `nginx-security-headers.conf` |
| `pnpm test:unit` | Full Vitest unit & component suite (144 test files) |
| `pnpm build` | CSP check, git commit stamp, minified service worker, and production Vite bundle |

## Operator Outages

A wallet that has previously loaded on this browser can unlock and show its last synced balance and activity during a temporary Arkade operator outage. Settings and local backup controls remain accessible. The wallet checks for reconnection and resumes operator-dependent actions when the service returns. First-time setup requires a reachable operator.

## Recovering an Asset Mint

Minting with a new control asset requires two separate issuances. The wallet saves a local recovery record before submitting each one and imports the control asset as soon as its issuance is known. If the control asset is not yet spendable, the wait ends after 60 seconds; return to the mint screen and resume the original mint without issuing another control asset. This flow requires Web Locks support and a secure browser context.

If an issuance's outcome is unknown (for example, the browser closed while submitting it), the wallet cannot determine safely whether retrying would create a duplicate. Check wallet activity and contact support before discarding the recovery record. Discarding it or clearing browser storage can make a later mint incur another fee. Recovery records are stored in this browser, not in the Nostr backup; use the same wallet and operator to resume.

## Environment Variables

| Variable | Description | Example Value |
| --- | --- | --- |
| `VITE_OPERATOR_URL` | Override the default operator URL (`VITE_ARK_SERVER` still works) | `http://localhost:7070` |
| `VITE_APP_VERSION` | App version string shown in support diagnostics | `1.2.3` |
| `VITE_CHATWOOT_WEBSITE_TOKEN` | ChatWoot website token for customer support integration | `your-token` |
| `VITE_CHATWOOT_BASE_URL` | ChatWoot server base URL for customer support integration | `https://app.chatwoot.com` |
| `VITE_EXECUTOR_ENABLED` | Set to `false` to turn the Executor off (no in-app setting) | `false` |
| `VITE_EXECUTOR_URL` | Override the network's Executor, which boards and renews offline | `http://localhost:7280` |
| `VITE_EXECUTOR_RENEWAL_WINDOW` | Regtest only: the Executor's renewal window in seconds | `85800` |
| `VITE_MAX_PERCENTAGE` | Override the max fee percentage (default 10) | `5` |
| `VITE_NOSTR_RELAY_URL` | Override the default Nostr relay URLs for backup | `wss://relay.example.com` |
| `VITE_SENTRY_DSN` | Enable Sentry error tracking (only in production, not on localhost) | `your-sentry-dsn` |
| `VITE_UTXO_MAX_AMOUNT` | Override the server's `utxoMaxAmount` | `-1` |
| `VITE_UTXO_MIN_AMOUNT` | Override the server's `utxoMinAmount` | `330` |
| `VITE_VERIFIED_ASSETS_URL` | URL to fetch the verified assets list | `https://arklabshq.github.io/asset-registry/mutinynet.json` |
| `VITE_VTXO_MAX_AMOUNT` | Override the server's `vtxoMaxAmount` | `-1` |
| `VITE_VTXO_MIN_AMOUNT` | Override the server's `vtxoMinAmount` | `330` |
| `CI` | Set to `true` for Continuous Integration environments | `true` |
| `GENERATE_SOURCEMAP` | Disable source map generation during build | `false` |

## Docker

Build and run locally with runtime environment injection:

```bash
docker build -t arkade-wallet .
docker run -p 8080:80 \
  -e VITE_OPERATOR_URL=https://arkade.computer \
  arkade-wallet
```

Open [http://localhost:8080](http://localhost:8080) to view the wallet.

### Content Security Policy

Static CSP headers live in `nginx-security-headers.conf` (Docker) and `public/_headers` (Cloudflare Pages):

- Setting `VITE_CHATWOOT_BASE_URL` to a host other than `https://app.chatwoot.com` requires adding that origin to `script-src` in the file your deployment uses.
- The inline theme bootstrap in `index.html` is allowed by hash. `pnpm csp:check` (run on pre-commit and before `pnpm build`) verifies it; `pnpm csp:fix` updates it after editing that block.
- `public/_headers` allows `https://static.cloudflareinsights.com` for Cloudflare Web Analytics. Disable edge features that inject _inline_ scripts (Rocket Loader, Email Obfuscation), which the hash-only `script-src` blocks.

## Getting Started

### Prerequisites

- Node.js v24.22.1 (see `.nvmrc`)
- `pnpm` >= 10
- Docker (optional, only required for local regtest / E2E tests)

### Install & Run

```bash
pnpm install
pnpm start
```

Opens the dev server at [http://localhost:3002](http://localhost:3002).

### Local Regtest & E2E Tests

Start the local Arkade regtest stack (`regtest/regtest.mjs` — no Nigiri required):

```bash
pnpm regtest:start
```

Fund a local regtest wallet (copy a `bcrt1...` address from **Receive**):

```bash
node regtest/regtest.mjs faucet <bcrt-address> <btc> --confirm
```

Run Playwright E2E tests (install browsers once with `pnpm exec playwright install`):

```bash
pnpm test:e2e
pnpm test:e2e --ui
```

Stop or tear down the stack with `pnpm regtest:stop` / `pnpm regtest:clean`.

> On CI (`.github/workflows/playwright.yml`), E2E specs are split explicitly into `assets-send` (`asset.test.ts`, `send.test.ts`) and `core` (all other `src/test/e2e/*.test.ts`). Add new E2E files to one of those groups so CI runs them.

## App Links

Another site can open the wallet with a query string. The wallet asks before it shares an address or sends funds, then returns to `callback` by navigating there. Build the link with `URLSearchParams`:

- **Connect**: `https://arkade.money/?action=connect&callback=<https-url>`
  - Approval opens `callback?address=<ark-address>&pubkey=<64-hex>`. Decline opens `callback?error=denied`.
- **Pay**: `https://arkade.money/?action=send&request=<percent-encoded-BIP21>&callback=<https-url>` (`callback` optional)
  - Success opens `callback?status=sent&txid=<txid>` (for on-chain swaps, deferred until the payout claim broadcasts). Decline or malformed input opens `callback?error=denied` or `callback?error=invalid`.

`callback` must be `https://` (or `http://` on `localhost`, `127.0.0.1`, or `[::1]`) and total query length must stay under 6,000 characters. Installed Chromium PWAs also handle `web+arkade://connect?...` and `web+arkade://send?...` (`public/manifest.json`).

## Solver Priority & Open Offers

- **Solver priority**: **Settings → Solvers** provides a Priority view (Manual, Most used, or Lowest estimated cost per give/receive direction, with optional Prefer first and card/direction pauses) plus a Cards view for built-in and pasted solver cards. Repeated quote failures apply an exponential cooldown (1 min up to 15 min) while preserving saved preferences.
- **Open offers**: **Swap → View quotes** uses saved solver routing first and falls back to public open offers over configured Nostr relays (`VITE_NOSTR_RELAY_URL` overrides bootstrap relays) when no eligible saved solver covers the pair/amount. Public searches share only the selected pair and amount — never the recipient address, invoice, or wallet identity.

## Troubleshooting

### `address already in use` (Port 5000) on macOS

macOS AirPlay Receiver binds port 5000 by default and conflicts with `pnpm regtest:start`. Disable it in **System Settings → General → AirDrop & Handoff → AirPlay Receiver**.
