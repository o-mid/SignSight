export const WALLET_CHAIN_ID = 'eip155:11155111';

export function normalizeChainId(chainId: string | number | undefined): string | undefined {
  if (chainId === undefined) {
    return undefined;
  }
  if (typeof chainId === 'number') {
    if (!Number.isFinite(chainId)) {
      return undefined;
    }
    return `eip155:${chainId}`;
  }
  const trimmed = chainId.trim();
  if (trimmed.length === 0) {
    return undefined;
  }
  const raw = trimmed.includes(':') ? (trimmed.split(':')[1] ?? '') : trimmed;
  if (raw.length === 0) {
    return undefined;
  }
  if (/^0x[0-9a-fA-F]+$/.test(raw)) {
    return `eip155:${Number.parseInt(raw, 16)}`;
  }
  if (/^[0-9]+$/.test(raw)) {
    return `eip155:${raw}`;
  }
  return trimmed.includes(':') ? trimmed : `eip155:${trimmed}`;
}
