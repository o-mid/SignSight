import { decodeErc20Calldata, type DecodeResult } from '../decode/decodeCalldata';
import { reviewTitle } from '../decode/reviewLabel';
import { parseTypedData, typedReviewTitle, type TypedDataView } from '../decode/typedData';
import { evaluateSigningRisk } from '../risk/evaluateSigningRisk';
import { summarizeRisk } from '../risk/summarizeRisk';
import type { RiskRow } from '../risk/types';
import { readPersonalSignPayload } from '../wallet/personalSign';
import { isMalformedSiwe, type SiweFields } from '../wallet/siwe';

export type ReviewModel = {
  method: string;
  title: string;
  decode: DecodeResult | { kind: 'message' | 'siwe' | 'typed' | 'undecoded' };
  typed: TypedDataView | null;
  risks: RiskRow[];
  plainSummary: string;
  raw: string;
  personalSignText: string | null;
};

function objectRecord(value: unknown): Record<string, unknown> | undefined {
  if (typeof value !== 'object' || value === null) {
    return undefined;
  }
  return value as Record<string, unknown>;
}

function transactionFields(params: unknown): { data?: string; to?: string } {
  if (!Array.isArray(params) || params.length === 0) {
    return {};
  }
  const tx = objectRecord(params[0]);
  return {
    data: typeof tx?.data === 'string' ? tx.data : undefined,
    to: typeof tx?.to === 'string' ? tx.to : undefined,
  };
}

function siweTitle(fields: SiweFields): string {
  if (isMalformedSiwe(fields) || fields.domain === undefined) {
    return 'Could not decode';
  }
  return `Sign in to ${fields.domain}`;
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
    };
  }

  if (method === 'eth_signTypedData_v4' || method === 'eth_signTypedData') {
    const typed = parseTypedData(params);
    const title = typedReviewTitle(typed);
    const risks = evaluateSigningRisk({
      method: 'eth_signTypedData_v4',
      chainId,
      decode: { kind: typed.malformed ? 'undecoded' : 'typed' },
      typed,
    }).rows;
    return {
      method,
      title,
      decode: { kind: typed.malformed ? 'undecoded' : 'typed' },
      typed,
      risks,
      plainSummary: summarizeRisk(risks, title),
      raw: typed.raw,
      personalSignText: null,
    };
  }

  if (method === 'eth_sendTransaction') {
    const tx = transactionFields(params);
    const decoded = decodeErc20Calldata(tx.data);
    const title = reviewTitle({ kind: decoded.kind, tokenAddress: tx.to });
    const risks = evaluateSigningRisk({
      method,
      chainId,
      decode: decoded,
    }).rows;
    return {
      method,
      title,
      decode: decoded,
      typed: null,
      risks,
      plainSummary: summarizeRisk(risks, title),
      raw: tx.data ?? '',
      personalSignText: null,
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
  };
}
