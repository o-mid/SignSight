# Architecture

```mermaid
flowchart LR
  dApp[Test dApp] -->|wc URI| Pair[Pair screen]
  Pair --> WalletKit
  WalletKit -->|session_proposal| Session[Session sheet]
  Session -->|countdown approve or reject| WalletKit
  WalletKit -->|session_request| Review[Review sheet]
  WalletKit -->|session_authenticate| Review
  Review --> Build[src/review/buildReview.ts]
  Build --> Decode[src/decode]
  Build --> Risk[src/risk]
  Review --> Explainer[src/explain]
  Review -->|reject or dry-run error| WalletKit
  Review --> History[Local history]
```

- Wallet side: `@reown/walletkit` + `@walletconnect/react-native-compat` (compat import is first in `index.js`).
- One chain: Sepolia. Methods: `eth_sendTransaction`, `personal_sign`, `eth_signTypedData_v4`, `session_authenticate`.
- Decode uses viem `decodeFunctionData` for transfer, approve, increaseAllowance, decreaseAllowance, permit, and setApprovalForAll. EIP-712 review covers Permit, DAI-style `allowed`, and Permit2 amounts.
- `buildReview` is the review-sheet model. Risk rules and the plain-language summary are local functions. The explainer is optional copy.
