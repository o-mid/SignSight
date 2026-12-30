import { tokenSymbol } from './tokens';
import type { DecodeKind } from './decodeCalldata';

export function reviewTitle({
  kind,
  tokenAddress,
}: {
  kind: DecodeKind;
  tokenAddress?: string;
}): string {
  if (kind === 'undecoded') {
    return 'Could not decode';
  }
  if (kind === 'native_transfer') {
    return 'Send ETH';
  }

  const symbol = tokenAddress ? tokenSymbol(tokenAddress) : undefined;
  if (symbol && kind === 'approve') {
    return `Approve ${symbol}`;
  }
  if (symbol && kind === 'increase_allowance') {
    return `Increase ${symbol}`;
  }
  if (symbol && kind === 'decrease_allowance') {
    return `Decrease ${symbol}`;
  }
  if (symbol && kind === 'transfer') {
    return `Transfer ${symbol}`;
  }
  if (symbol && kind === 'permit') {
    return `Permit ${symbol}`;
  }
  if (symbol && kind === 'set_approval_for_all') {
    return `Approve all ${symbol}`;
  }

  if (kind === 'permit') {
    return tokenAddress && tokenAddress.length >= 10
      ? `Permit ${tokenAddress.slice(0, 6)}…${tokenAddress.slice(-4)}`
      : 'Permit';
  }
  if (kind === 'set_approval_for_all') {
    return tokenAddress && tokenAddress.length >= 10
      ? `Approve all ${tokenAddress.slice(0, 6)}…${tokenAddress.slice(-4)}`
      : 'Approve all';
  }

  if (tokenAddress && tokenAddress.length >= 10) {
    return `ERC-20 ${tokenAddress.slice(0, 6)}…${tokenAddress.slice(-4)}`;
  }

  return 'Could not decode';
}
