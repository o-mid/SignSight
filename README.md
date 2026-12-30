# SignSight

![SignSight](src/assets/banner.png)

React Native wallet sample. A dApp pairs over WalletConnect. The review sheet shows the request before Reject or Dry-run.

It decodes `eth_sendTransaction` calldata for ERC-20 `transfer`, `approve`, `increaseAllowance`, `decreaseAllowance`, `permit`, and `setApprovalForAll`. It also reviews `personal_sign`, `eth_signTypedData_v4` (including Permit and Permit2), and `session_authenticate` (SIWE). Unknown methods and calldata that cannot be decoded are labeled `Could not decode` with high severity. A local rule-based summary sits under the title. It does not call a network and does not need an API key.

This is not a custodial product. Dry-run never broadcasts. There is no seed-phrase flow and no mainnet funds.

## Quickstart

These commands were run in this repo on Node 24:

```
npm install
npm run typecheck
npm test -- --watchAll=false
npm run lint
```

`npm install` completed. Typecheck exited 0. Jest reported 12 suites and 77 tests passed. ESLint reported 0 errors and 15 `no-void` warnings.

To open the native app after that:

```
cp .env.example .env
```

Set `WALLETCONNECT_PROJECT_ID` in `.env`. Leave `EXPLAIN_PROVIDER=mock`. Then:

```
npx react-native run-ios
# or
npx react-native run-android
```

The iOS and Android run commands were not executed here. No simulator, emulator, or device build was run. Pairing, camera scan, and a live WalletConnect review were not exercised on a device.

Do not commit `.env`. Do not invent a project id.

Package: `com.signsight.app`. Scheme: `signsight://`.

## Architecture

```mermaid
flowchart LR
  dApp[Test dApp] -->|wc URI| Pair[Pair screen]
  Pair --> WalletKit
  WalletKit -->|session_proposal| Session[Session sheet]
  Session -->|approve or reject| WalletKit
  WalletKit -->|session_request| Review[Review sheet]
  WalletKit -->|session_authenticate| Review
  Review --> Decode[src/decode]
  Review --> Risk[src/risk]
  Review --> Summary[plain-language summary]
  Review --> Explainer[src/explain]
  Review -->|reject or dry-run error| WalletKit
```

- `src/review/buildReview.ts` turns a WalletConnect method and params into a title, risk rows, and the local summary.
- Decode and risk rules run on device. The optional Explain button is copy only. High-severity rows drop Explain text that says `safe`, `no risk`, `looks fine`, or `harmless`.
- Sepolia only (`eip155:11155111`).

More detail: [docs/architecture.md](docs/architecture.md), [docs/demo.md](docs/demo.md), [docs/threat-model.md](docs/threat-model.md).

## Known limits

- Native iOS and Android were not built or launched in this pass.
- Token symbols come from a short static map. Other contracts show a shortened address.
- Spender allowlist is empty, so every decoded spender is `Unknown spender`.
- Explain over HTTP needs `EXPLAIN_API_URL` and `EXPLAIN_API_KEY`. The default mock explainer does not.
- Demo signer needs `DEMO_SIGNER_KEY` and talks only to `DEMO_SIGNER_RPC`.
- ESLint still warns on `void` promise calls in the screens.
- Token amounts are shown as raw integers. The sample does not fetch ERC-20 decimals.

## Demo

See [docs/demo.md](docs/demo.md). Pair, watch the session countdown, review an infinite USDT approve, read the risk rows, Reject, check History.

## Tests

```
npm test -- --watchAll=false
```

The suite covers calldata decode, typed-data Permit paths, SIWE parse, dry-run responses, the explainer post-filter, and review titles for approvals, permits, unknown calls, `personal_sign`, and SIWE.
