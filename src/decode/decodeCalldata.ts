import { decodeFunctionData, encodeFunctionData } from 'viem';
import { daiPermitAbi, erc20Abi } from './erc20Abi';

export type DecodeKind =
  | 'transfer'
  | 'approve'
  | 'increase_allowance'
  | 'decrease_allowance'
  | 'set_approval_for_all'
  | 'permit'
  | 'native_transfer'
  | 'undecoded';

export type DecodeResult = {
  kind: DecodeKind;
  to?: `0x${string}`;
  spender?: `0x${string}`;
  amount?: bigint;
  token?: `0x${string}`;
  approved?: boolean;
};

function asAddress(value: unknown): `0x${string}` | undefined {
  return typeof value === 'string' && /^0x[0-9a-fA-F]{40}$/.test(value)
    ? (value as `0x${string}`)
    : undefined;
}

function decodeWithAbi(
  abi: typeof erc20Abi | typeof daiPermitAbi,
  data: `0x${string}`,
): DecodeResult | undefined {
  try {
    const decoded = decodeFunctionData({ abi, data });
    const encoded = encodeFunctionData({
      abi,
      functionName: decoded.functionName,
      args: decoded.args,
    });
    if (encoded.toLowerCase() !== data.toLowerCase()) {
      return undefined;
    }

    if (decoded.functionName === 'transfer') {
      return {
        kind: 'transfer',
        to: decoded.args[0],
        amount: decoded.args[1],
      };
    }

    if (decoded.functionName === 'approve') {
      return {
        kind: 'approve',
        spender: decoded.args[0],
        amount: decoded.args[1],
      };
    }

    if (decoded.functionName === 'increaseAllowance') {
      return {
        kind: 'increase_allowance',
        spender: decoded.args[0],
        amount: decoded.args[1],
      };
    }

    if (decoded.functionName === 'decreaseAllowance') {
      return {
        kind: 'decrease_allowance',
        spender: decoded.args[0],
        amount: decoded.args[1],
      };
    }

    if (decoded.functionName === 'setApprovalForAll') {
      return {
        kind: 'set_approval_for_all',
        spender: decoded.args[0],
        approved: decoded.args[1],
      };
    }

    if (decoded.functionName === 'permit') {
      const spender = asAddress(decoded.args[1]);
      if (abi === daiPermitAbi) {
        const allowed = decoded.args[4] === true;
        return {
          kind: 'permit',
          spender,
          approved: allowed,
        };
      }
      return {
        kind: 'permit',
        spender,
        amount: decoded.args[2] as bigint,
      };
    }

    return undefined;
  } catch {
    return undefined;
  }
}

export function decodeErc20Calldata(
  data: string | undefined | null,
): DecodeResult {
  if (data == null || data === '' || data === '0x') {
    return { kind: 'undecoded' };
  }

  if (!/^0x[0-9a-fA-F]+$/.test(data)) {
    return { kind: 'undecoded' };
  }

  const hex = data as `0x${string}`;
  return (
    decodeWithAbi(erc20Abi, hex) ??
    decodeWithAbi(daiPermitAbi, hex) ?? { kind: 'undecoded' }
  );
}
