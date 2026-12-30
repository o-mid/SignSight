import { formatEther, maxUint256 } from 'viem';
import { decodeErc20Calldata, type DecodeResult } from '../decode/decodeCalldata';
import { reviewTitle } from '../decode/reviewLabel';
import { hasCalldata, readTransactionRequest } from '../decode/txRequest';
import {
  MAX_UINT160,
  parseTypedData,
  typedReviewTitle,
  type TypedDataView,
} from '../decode/typedData';
import { evaluateSigningRisk } from '../risk/evaluateSigningRisk';
import { summarizeRisk } from '../risk/summarizeRisk';
import type { RiskRow } from '../risk/types';
import { readPersonalSignPayload } from '../wallet/personalSign';
import { isMalformedSiwe, type SiweFields } from '../wallet/siwe';

export type ReviewField = {
  label: string;
  value: string;
};

export type ReviewModel = {
  method: string;
  title: string;
  decode: DecodeResult | { kind: 'message' | 'siwe' | 'typed' | 'undecoded' };
  typed: TypedDataView | null;
  risks: RiskRow[];
  plainSummary: string;
  raw: string;
  personalSignText: string | null;
  fields: ReviewField[];
};

function amountLabel(amount: bigint | undefined, allowed?: boolean): string | undefined {
  if (allowed === true || amount === maxUint256 || amount === MAX_UINT160) {
    return 'Unlimited';
  }
  if (amount === undefined) {
    return undefined;
  }
  return amount.toString();
}

function ethLabel(wei: bigint | undefined): string | undefined {
  if (wei === undefined) {
    return undefined;
  }
  return `${formatEther(wei)} ETH`;
}

function pushField(fields: ReviewField[], label: string, value: string | undefined): void {
  if (value !== undefined && value.length > 0) {
    fields.push({ label, value });
  }
}

function siweTitle(fields: SiweFields): string {
  if (isMalformedSiwe(fields) || fields.domain === undefined) {
    return 'Could not decode';
  }
  return `Sign in to ${fields.domain}`;
}

function transactionFields(input: {
  to?: string;
  decoded: DecodeResult;
  valueWei?: bigint;
}): ReviewField[] {
  const fields: ReviewField[] = [];
  if (input.decoded.kind === 'native_transfer') {
    pushField(fields, 'Recipient', input.to);
    pushField(fields, 'Amount', ethLabel(input.valueWei ?? 0n));
    return fields;
  }

  pushField(fields, 'Token contract', input.to);
  if (input.decoded.kind === 'transfer') {
    pushField(fields, 'Recipient', input.decoded.to);
    pushField(fields, 'Amount', amountLabel(input.decoded.amount));
  }
  if (
    input.decoded.kind === 'approve' ||
    input.decoded.kind === 'increase_allowance' ||
    input.decoded.kind === 'decrease_allowance' ||
    input.decoded.kind === 'permit'
  ) {
    pushField(fields, 'Spender', input.decoded.spender);
    pushField(
      fields,
      'Amount',
      amountLabel(input.decoded.amount, input.decoded.approved),
    );
  }
  if (input.decoded.kind === 'set_approval_for_all') {
    pushField(fields, 'Operator', input.decoded.spender);
    pushField(
      fields,
      'Amount',
      input.decoded.approved === true ? 'Unlimited' : 'Revoked',
    );
  }
  if (input.valueWei !== undefined && input.valueWei > 0n) {
    pushField(fields, 'ETH value', ethLabel(input.valueWei));
  }
  return fields;
}

function typedFields(typed: TypedDataView): ReviewField[] {
  const fields: ReviewField[] = [];
  pushField(fields, 'Verifying contract', typed.verifyingContract);
  if (typed.primaryType === 'Permit') {
    pushField(fields, 'Token contract', typed.verifyingContract);
  }
  pushField(fields, 'Spender', typed.spender);
  if (typed.permitEntries !== undefined) {
    typed.permitEntries.forEach((entry, index) => {
      const n = String(index + 1);
      pushField(fields, `Permit ${n} token`, entry.token);
      pushField(fields, `Permit ${n} amount`, amountLabel(entry.amount));
    });
    return fields;
  }
  const details = typed.message.details;
  if (typeof details === 'object' && details !== null && !Array.isArray(details)) {
    const record = details as Record<string, unknown>;
    if (typeof record.token === 'string') {
      pushField(fields, 'Token contract', record.token);
    }
  }
  pushField(fields, 'Amount', amountLabel(typed.value, typed.allowed));
  return fields;
}

export function buildReview(input: {
  method: string;
  params?: unknown;
  chainId?: string;
  siweFields?: SiweFields;
}): ReviewModel {
  const { method, params, chainId, siweFields } = input;

  if (method === 'session_authenticate') {
    const fields = siweFields ?? {
      domain: undefined,
      address: undefined,
      statement: undefined,
      uri: undefined,
      chain: undefined,
      nonce: undefined,
      issuedAt: undefined,
      expiration: undefined,
    };
    const malformed = isMalformedSiwe(fields);
    const title = siweTitle(fields);
    const risks = evaluateSigningRisk({
      method,
      chainId,
      decode: { kind: malformed ? 'undecoded' : 'siwe' },
      siwe: {
        domain: fields.domain,
        nonce: fields.nonce,
        chain: fields.chain,
        malformed,
      },
    }).rows;
    return {
      method,
      title,
      decode: { kind: malformed ? 'undecoded' : 'siwe' },
      typed: null,
      risks,
      plainSummary: summarizeRisk(risks, title),
      raw: '',
      personalSignText: null,
      fields: [],
    };
  }

  if (method === 'personal_sign') {
    const payload = readPersonalSignPayload(params);
    const title = payload?.text ?? (payload ? 'Not plain text' : 'Could not decode');
    const risks = evaluateSigningRisk({
      method,
      chainId,
      decode: { kind: payload ? 'message' : 'undecoded' },
      personalSignHex: payload?.hex,
      personalSignText: payload?.text,
    }).rows;
    return {
      method,
      title,
      decode: { kind: payload ? 'message' : 'undecoded' },
      typed: null,
      risks,
      plainSummary: summarizeRisk(risks, title),
      raw: payload?.raw ?? '',
      personalSignText: payload?.text ?? null,
      fields: payload?.text ? [{ label: 'Message', value: payload.text }] : [],
    };
  }

  if (method === 'eth_signTypedData_v4' || method === 'eth_signTypedData') {
    const typed = parseTypedData(params);
    const title = typed.permitBatchIncomplete
      ? 'Could not decode'
      : typedReviewTitle(typed);
    const risks = evaluateSigningRisk({
      method: 'eth_signTypedData_v4',
      chainId,
      decode: { kind: typed.malformed || typed.permitBatchIncomplete ? 'undecoded' : 'typed' },
      typed,
    }).rows;
    return {
      method,
      title,
      decode: {
        kind: typed.malformed || typed.permitBatchIncomplete ? 'undecoded' : 'typed',
      },
      typed,
      risks,
      plainSummary: summarizeRisk(risks, title),
      raw: typed.raw,
      personalSignText: null,
      fields: typed.malformed ? [] : typedFields(typed),
    };
  }

  if (method === 'eth_sendTransaction') {
    const tx = readTransactionRequest(params);
    const calldataPresent = hasCalldata(tx.calldata);
    let decoded: DecodeResult;
    if (tx.calldataMismatch) {
      decoded = { kind: 'undecoded' };
    } else if (!calldataPresent && tx.to) {
      decoded = { kind: 'native_transfer', to: tx.to as `0x${string}` };
    } else {
      decoded = decodeErc20Calldata(tx.calldata);
    }

    const title =
      decoded.kind === 'native_transfer'
        ? 'Send ETH'
        : reviewTitle({ kind: decoded.kind, tokenAddress: tx.to });
    const nativeValueWithCalldata =
      calldataPresent && tx.valueWei !== undefined && tx.valueWei > 0n;
    const risks = evaluateSigningRisk({
      method,
      chainId,
      decode: decoded,
      nativeValueWei: tx.valueWei,
      nativeValueUnreadable: tx.valueUnreadable,
      calldataMismatch: tx.calldataMismatch,
      nativeValueWithCalldata,
    }).rows;
    return {
      method,
      title: tx.calldataMismatch ? 'Could not decode' : title,
      decode: decoded,
      typed: null,
      risks,
      plainSummary: summarizeRisk(risks, tx.calldataMismatch ? 'Could not decode' : title),
      raw: tx.calldata ?? '',
      personalSignText: null,
      fields: tx.calldataMismatch
        ? []
        : transactionFields({
            to: tx.to,
            decoded,
            valueWei: tx.valueUnreadable ? undefined : tx.valueWei,
          }),
    };
  }

  const title = 'Could not decode';
  const risks = evaluateSigningRisk({
    method,
    chainId,
    decode: { kind: 'undecoded' },
  }).rows;
  return {
    method,
    title,
    decode: { kind: 'undecoded' },
    typed: null,
    risks,
    plainSummary: summarizeRisk(risks, title),
    raw: '',
    personalSignText: null,
    fields: [],
  };
}
