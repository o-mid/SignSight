import { createWalletClient, http, type Hex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { foundry } from 'viem/chains';
import { demoSignerKey, demoSignerRpc } from '../app/env';
import { normalizeChainId } from '../decode/chainId';
import { parseTypedData } from '../decode/typedData';
import { readTransactionRequest } from '../decode/txRequest';
import { readPersonalSignPayload } from './personalSign';

function accountFromEnv() {
  const key = demoSignerKey();
  if (!/^0x[0-9a-fA-F]{64}$/.test(key)) {
    throw new Error('Demo signer key is missing.');
  }
  return privateKeyToAccount(key as Hex);
}

function signingTypes(
  types: Record<string, unknown>,
): Record<string, { name: string; type: string }[]> {
  const out: Record<string, { name: string; type: string }[]> = {};
  for (const [key, value] of Object.entries(types)) {
    if (key === 'EIP712Domain' || !Array.isArray(value)) {
      continue;
    }
    out[key] = value as { name: string; type: string }[];
  }
  return out;
}

function domainChainId(value: unknown): number | undefined {
  if (typeof value !== 'number' && typeof value !== 'string') {
    return undefined;
  }
  const normalized = normalizeChainId(value);
  if (normalized === undefined) {
    return undefined;
  }
  const raw = normalized.includes(':') ? normalized.split(':')[1] : normalized;
  const parsed = Number.parseInt(raw ?? '', 10);
  return Number.isFinite(parsed) ? parsed : undefined;
}

async function signTyped(params: unknown): Promise<Hex> {
  const typed = parseTypedData(params);
  if (typed.malformed || typed.primaryType === undefined || typed.permitBatchIncomplete) {
    throw new Error('Typed data is malformed.');
  }
  const account = accountFromEnv();
  return account.signTypedData({
    domain: {
      name: typed.name,
      version:
        typeof typed.domain.version === 'string' ? typed.domain.version : undefined,
      chainId: domainChainId(typed.domain.chainId),
      verifyingContract: typed.verifyingContract as Hex | undefined,
    },
    types: signingTypes(typed.types),
    primaryType: typed.primaryType,
    message: typed.message,
  });
}

export function demoSendPayload(params: unknown): {
  to?: Hex;
  data?: Hex;
  value: bigint;
} {
  const tx = readTransactionRequest(params);
  if (tx.calldataMismatch) {
    throw new Error('Transaction data and input differ.');
  }
  if (tx.valueUnreadable) {
    throw new Error('Transaction value is unreadable.');
  }
  return {
    to: typeof tx.to === 'string' ? (tx.to as Hex) : undefined,
    data: typeof tx.calldata === 'string' ? (tx.calldata as Hex) : undefined,
    value: tx.valueWei ?? 0n,
  };
}

async function sendLocal(params: unknown): Promise<Hex> {
  const payload = demoSendPayload(params);
  const account = accountFromEnv();
  const client = createWalletClient({
    account,
    chain: foundry,
    transport: http(demoSignerRpc()),
  });
  return client.sendTransaction(payload);
}

export function demoSignerConfigured(): boolean {
  return /^0x[0-9a-fA-F]{64}$/.test(demoSignerKey());
}

export async function signDemoRequest(method: string, params: unknown): Promise<Hex> {
  if (method === 'personal_sign') {
    const payload = readPersonalSignPayload(params);
    if (payload === undefined) {
      throw new Error('Sign payload is missing.');
    }
    if (payload.hex) {
      return accountFromEnv().signMessage({ message: { raw: payload.hex as Hex } });
    }
    if (payload.text) {
      return accountFromEnv().signMessage({ message: payload.text });
    }
    throw new Error('Sign payload is missing.');
  }
  if (method === 'eth_signTypedData_v4') {
    return signTyped(params);
  }
  if (method === 'eth_sendTransaction') {
    return sendLocal(params);
  }
  throw new Error('Method is not supported.');
}
