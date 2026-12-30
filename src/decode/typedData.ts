import { maxUint256 } from 'viem';
import { normalizeChainId } from './chainId';
import { tokenSymbol } from './tokens';

export const MAX_UINT160 = 2n ** 160n - 1n;

export type TypedDataView = {
  name?: string;
  verifyingContract?: string;
  chainId?: string;
  primaryType?: string;
  domain: Record<string, unknown>;
  types: Record<string, unknown>;
  message: Record<string, unknown>;
  raw: string;
  malformed: boolean;
  value?: bigint;
  spender?: string;
  allowed?: boolean;
  permitBatchIncomplete?: boolean;
  permitEntries?: {
    token?: string;
    amount?: bigint;
    expiration?: string;
    nonce?: string;
  }[];
};

function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return undefined;
  }
  return value as Record<string, unknown>;
}

function tryParseJson(value: string): unknown {
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return undefined;
  }
}

function looksLikeTypedData(value: unknown): boolean {
  const record = asRecord(value);
  return record !== undefined && ('domain' in record || 'types' in record || 'primaryType' in record);
}

function payloadFromParams(params: unknown): unknown {
  if (!Array.isArray(params) || params.length === 0) {
    return undefined;
  }

  for (const item of params) {
    if (looksLikeTypedData(item)) {
      return item;
    }
    if (typeof item === 'string') {
      const parsed = tryParseJson(item);
      if (looksLikeTypedData(parsed)) {
        return parsed;
      }
    }
  }

  return undefined;
}

function readString(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key];
  if (typeof value === 'string' && value.length > 0) {
    return value;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  return undefined;
}

function readBigInt(value: unknown): bigint | undefined {
  if (typeof value === 'bigint') {
    return value;
  }
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0) {
    return BigInt(value);
  }
  if (typeof value === 'string' && value.length > 0) {
    try {
      return BigInt(value);
    } catch {
      return undefined;
    }
  }
  return undefined;
}

function nestedDetails(message: Record<string, unknown>): Record<string, unknown> | undefined {
  return asRecord(message.details);
}

function readPermitEntries(message: Record<string, unknown>): {
  entries?: {
    token?: string;
    amount?: bigint;
    expiration?: string;
    nonce?: string;
  }[];
  incomplete: boolean;
} {
  const details = message.details;
  if (!Array.isArray(details)) {
    return { incomplete: true };
  }
  if (details.length === 0) {
    return { incomplete: true };
  }
  const entries = details.map((item) => {
    const record = asRecord(item);
    if (record === undefined) {
      return {};
    }
    return {
      token: typeof record.token === 'string' ? record.token : undefined,
      amount: readBigInt(record.amount),
      expiration:
        typeof record.expiration === 'string' || typeof record.expiration === 'number'
          ? String(record.expiration)
          : undefined,
      nonce:
        typeof record.nonce === 'string' || typeof record.nonce === 'number'
          ? String(record.nonce)
          : undefined,
    };
  });
  const incomplete = entries.some(
    (entry) => entry.token === undefined || entry.amount === undefined,
  );
  return { entries, incomplete };
}

function messageAmount(message: Record<string, unknown>): bigint | undefined {
  const details = nestedDetails(message);
  if (Array.isArray(message.details)) {
    return undefined;
  }
  return (
    readBigInt(message.value) ??
    readBigInt(message.amount) ??
    (details ? readBigInt(details.amount) : undefined)
  );
}

function messageSpender(message: Record<string, unknown>): string | undefined {
  const spender = message.spender;
  return typeof spender === 'string' ? spender : undefined;
}

function messageAllowed(message: Record<string, unknown>): boolean | undefined {
  return typeof message.allowed === 'boolean' ? message.allowed : undefined;
}

export function parseTypedData(params: unknown): TypedDataView {
  const payload = payloadFromParams(params);
  const record = asRecord(payload);
  if (record === undefined) {
    return { domain: {}, types: {}, message: {}, raw: '', malformed: true };
  }

  const domain = asRecord(record.domain);
  const types = asRecord(record.types);
  const primaryType = readString(record, 'primaryType');
  const message = asRecord(record.message) ?? {};
  const name = domain ? readString(domain, 'name') : undefined;
  const verifyingContract = domain ? readString(domain, 'verifyingContract') : undefined;
  const rawChain = domain?.chainId;
  const chainId = normalizeChainId(
    typeof rawChain === 'number' || typeof rawChain === 'string' ? rawChain : undefined,
  );
  const permitBatch =
    primaryType === 'PermitBatch' ? readPermitEntries(message) : undefined;
  const malformed =
    domain === undefined ||
    types === undefined ||
    primaryType === undefined ||
    (primaryType !== undefined && types[primaryType] === undefined);

  let raw = '';
  try {
    raw = JSON.stringify(record, null, 2);
  } catch {
    raw = '';
  }

  return {
    name,
    verifyingContract,
    chainId,
    primaryType,
    domain: domain ?? {},
    types: types ?? {},
    message,
    raw,
    malformed,
    value: messageAmount(message),
    spender: messageSpender(message),
    allowed: messageAllowed(message),
    permitBatchIncomplete: permitBatch?.incomplete,
    permitEntries: permitBatch?.entries,
  };
}

export function isPermitLike(typed: TypedDataView): boolean {
  if (typed.malformed || typed.primaryType === undefined) {
    return false;
  }
  return (
    typed.primaryType === 'Permit' ||
    typed.primaryType === 'PermitSingle' ||
    typed.primaryType === 'PermitBatch' ||
    typed.spender !== undefined ||
    typed.allowed !== undefined
  );
}

export function isEip2612Permit(typed: TypedDataView): boolean {
  if (typed.malformed || typed.primaryType !== 'Permit') {
    return false;
  }
  const hasOwner = typed.message.owner !== undefined || typed.message.holder !== undefined;
  const hasSpender = typed.message.spender !== undefined;
  const hasAmount = typed.message.value !== undefined || typed.message.allowed !== undefined;
  const hasNonce = typed.message.nonce !== undefined;
  return hasOwner && hasSpender && hasAmount && hasNonce;
}

export function isKnownVerifyingContract(address: string | undefined): boolean {
  if (address === undefined) {
    return false;
  }
  return tokenSymbol(address) !== undefined;
}

export function isPermitInfinite(
  value: bigint | undefined,
  allowed?: boolean,
): boolean {
  if (allowed === true) {
    return true;
  }
  return value === maxUint256 || value === MAX_UINT160;
}

export function typedReviewTitle(typed: TypedDataView): string {
  if (typed.malformed || typed.primaryType === undefined) {
    return 'Could not decode';
  }
  const symbol = typed.verifyingContract
    ? tokenSymbol(typed.verifyingContract)
    : undefined;
  if (isEip2612Permit(typed) && symbol) {
    return `Permit ${symbol}`;
  }
  if (symbol) {
    return `${typed.primaryType} ${symbol}`;
  }
  return typed.primaryType;
}
