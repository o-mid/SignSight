# Threat model

SignSight is a portfolio demo wallet. It reviews WalletConnect requests on device. It is not a custodial product.

## Assets

- Inbound WalletConnect session proposals and requests
- Local history of reviews
- WalletConnect project id (public client id, still kept out of git)

## Trust

- Decode and risk rules run locally. They do not call a network.
- The plain-language summary is local, rule-based, and deterministic. It does not need an API key.
- The explainer is copy only. It is not a gate. Buttons ignore its summary.
- Dry-run never broadcasts and never returns a fake transaction hash, SIWE signature, or typed-data signature.
- Demo signer is optional and local. It uses `DEMO_SIGNER_KEY` from `.env` and only talks to `DEMO_SIGNER_RPC`.

## Threats

- A dApp can request an unlimited ERC-20 approve. The wallet flags `Unlimited approval`.
- A dApp can point at a different chain. The wallet flags `Different chain`.
- Calldata that is not a decoded transfer, approval, or permit is `Could not decode`.
- Any approve, permit, or `setApprovalForAll` spender is `Unknown spender` (empty allowlist).
- `setApprovalForAll` with `approved: true` is `Unlimited approval`.
- Transfer/approve to `0x000…0` is `Zero address`.
- `personal_sign` that is not plain UTF-8 is `Not plain text`.
- Typed data on the wrong chain is `Typed chain mismatch`.
- A verifying contract outside the static token map is `Unknown verifying contract`.
- Permit `value` at max uint256, Permit2 amount at max uint160, or DAI-style `allowed: true` is `Unlimited permit`.
- Typed data with a missing chain id is `Typed chain mismatch`.
- Malformed SIWE (missing domain or nonce) is rejected.
- A language-model summary can downplay risk. High-severity rows drop summaries that match `safe`, `no risk`, `looks fine`, or `harmless`. Risk rows stay on screen.

## Out of scope

Mainnet funds, seed phrases, official Tether claims.
