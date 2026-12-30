export type TxRequest = {
  to?: string;
  data?: string;
  input?: string;
  calldata?: string;
  calldataMismatch: boolean;
  valueWei?: bigint;
  valuePresent: boolean;
  valueUnreadable: boolean;
};

function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (typeof value !== 'object' || value === null) {
    return undefined;
  }
  return value as Record<string, unknown>;
}

function asHex(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function normalizeCalldata(value: string | undefined): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  return value.toLowerCase();
}

export function readTxValue(value: unknown): {
  wei?: bigint;
  present: boolean;
  unreadable: boolean;
} {
  if (value === undefined || value === null || value === '') {
    return { present: false, unreadable: false, wei: 0n };
  }
  if (typeof value === 'bigint') {
    if (value < 0n) {
      return { present: true, unreadable: true };
    }
    return { present: true, unreadable: false, wei: value };
  }
  if (typeof value === 'number') {
    if (!Number.isInteger(value) || value < 0 || !Number.isSafeInteger(value)) {
      return { present: true, unreadable: true };
    }
    return { present: true, unreadable: false, wei: BigInt(value) };
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      return { present: false, unreadable: false, wei: 0n };
    }
    try {
      const wei = BigInt(trimmed);
      if (wei < 0n) {
        return { present: true, unreadable: true };
      }
      return { present: true, unreadable: false, wei };
    } catch {
      return { present: true, unreadable: true };
    }
  }
  return { present: true, unreadable: true };
}

export function readTransactionRequest(params: unknown): TxRequest {
  if (!Array.isArray(params) || params.length === 0) {
    return {
      calldataMismatch: false,
      valuePresent: false,
      valueUnreadable: false,
    };
  }
  const tx = asRecord(params[0]);
  if (tx === undefined) {
    return {
      calldataMismatch: false,
      valuePresent: false,
      valueUnreadable: true,
    };
  }

  const data = asHex(tx.data);
  const input = asHex(tx.input);
  const dataNorm = normalizeCalldata(data);
  const inputNorm = normalizeCalldata(input);
  const calldataMismatch =
    dataNorm !== undefined && inputNorm !== undefined && dataNorm !== inputNorm;
  const value = readTxValue(tx.value);

  return {
    to: typeof tx.to === 'string' ? tx.to : undefined,
    data,
    input,
    calldata: calldataMismatch ? undefined : (data ?? input),
    calldataMismatch,
    valueWei: value.wei,
    valuePresent: value.present,
    valueUnreadable: value.unreadable,
  };
}

export function hasCalldata(calldata: string | undefined): boolean {
  if (calldata === undefined) {
    return false;
  }
  const trimmed = calldata.trim().toLowerCase();
  return trimmed.length > 0 && trimmed !== '0x';
}
