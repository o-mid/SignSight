import { maxUint256 } from 'viem';
import { normalizeChainId, WALLET_CHAIN_ID } from '../decode/chainId';
import {
  isKnownVerifyingContract,
  isPermitInfinite,
} from '../decode/typedData';
import type { RiskCode, RiskInput, RiskResult, RiskRow, RiskSeverity } from './types';

export { WALLET_CHAIN_ID };

const SPENDER_ALLOWLIST: readonly string[] = [];
const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

const RISK_LABELS: Record<RiskCode, string> = {
  infinite_approve: 'Unlimited approval',
  chain_mismatch: 'Different chain',
  undecoded: 'Could not decode',
  unknown_spender: 'Unknown spender',
  zero_address: 'Zero address',
  personal_sign_opaque: 'Not plain text',
  typed_chain_mismatch: 'Typed chain mismatch',
  typed_domain_untrusted: 'Unknown verifying contract',
  permit_infinite: 'Unlimited permit',
  native_value_with_calldata: 'ETH sent with calldata',
  unreadable_value: 'Unreadable value',
  calldata_mismatch: 'data and input differ',
};

const RISK_SEVERITY: Record<RiskCode, RiskSeverity> = {
  infinite_approve: 'high',
  chain_mismatch: 'high',
  undecoded: 'high',
  unknown_spender: 'high',
  zero_address: 'high',
  personal_sign_opaque: 'medium',
  typed_chain_mismatch: 'high',
  typed_domain_untrusted: 'high',
  permit_infinite: 'high',
  native_value_with_calldata: 'high',
  unreadable_value: 'high',
  calldata_mismatch: 'high',
};

function riskRow(code: RiskCode): RiskRow {
  return {
    code,
    label: RISK_LABELS[code],
    severity: RISK_SEVERITY[code],
  };
}

function isPlainUtf8FromHex(hex: string): boolean {
  const raw = hex.startsWith('0x') || hex.startsWith('0X') ? hex.slice(2) : hex;
  if (raw.length === 0 || raw.length % 2 !== 0) {
    return false;
  }
  if (!/^[0-9a-fA-F]+$/.test(raw)) {
    return false;
  }

  const bytes = new Uint8Array(raw.length / 2);
  for (let i = 0; i < raw.length; i += 2) {
    bytes[i / 2] = Number.parseInt(raw.slice(i, i + 2), 16);
  }

  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return text.length > 0 && !text.includes('\uFFFD');
  } catch {
    return false;
  }
}

function spenderUnknown(spender: string | undefined): boolean {
  if (spender === undefined) {
    return false;
  }
  return !SPENDER_ALLOWLIST.some(
    (allowed) => allowed.toLowerCase() === spender.toLowerCase(),
  );
}

function evaluateTypedRisk(input: RiskInput): RiskResult {
  const rows: RiskRow[] = [];
  const typed = input.typed;
  if (typed === undefined || typed.malformed) {
    rows.push(riskRow('undecoded'));
    return { rows };
  }
  if (typed.chainId === undefined) {
    rows.push(riskRow('typed_chain_mismatch'));
  } else if (normalizeChainId(typed.chainId) !== WALLET_CHAIN_ID) {
    rows.push(riskRow('typed_chain_mismatch'));
  }
  if (!isKnownVerifyingContract(typed.verifyingContract)) {
    rows.push(riskRow('typed_domain_untrusted'));
  }
  if (typed.permitBatchIncomplete) {
    rows.push(riskRow('undecoded'));
  }
  if (isPermitInfinite(typed.value, typed.allowed)) {
    rows.push(riskRow('permit_infinite'));
  }
  if (typed.permitEntries !== undefined) {
    for (const entry of typed.permitEntries) {
      if (isPermitInfinite(entry.amount)) {
        if (!rows.some((row) => row.code === 'permit_infinite')) {
          rows.push(riskRow('permit_infinite'));
        }
      }
    }
  }
  if (typed.spender !== undefined && spenderUnknown(typed.spender)) {
    rows.push(riskRow('unknown_spender'));
  }
  if (typed.spender !== undefined && typed.spender.toLowerCase() === ZERO_ADDRESS) {
    rows.push(riskRow('zero_address'));
  }
  return { rows };
}

function evaluateSiweRisk(input: RiskInput): RiskResult {
  const rows: RiskRow[] = [];
  const siwe = input.siwe;
  if (siwe === undefined || siwe.malformed) {
    rows.push(riskRow('undecoded'));
    return { rows };
  }
  const chain = siwe.chain ?? input.chainId;
  if (chain !== undefined && normalizeChainId(chain) !== WALLET_CHAIN_ID) {
    rows.push(riskRow('chain_mismatch'));
  }
  return { rows };
}

function evaluatePersonalSignRisk(input: RiskInput): RiskResult {
  const rows: RiskRow[] = [];
  if (input.chainId !== undefined && normalizeChainId(input.chainId) !== WALLET_CHAIN_ID) {
    rows.push(riskRow('chain_mismatch'));
  }
  if (input.personalSignText !== undefined && input.personalSignText !== null) {
    return { rows };
  }
  if (input.personalSignHex !== undefined && isPlainUtf8FromHex(input.personalSignHex)) {
    return { rows };
  }
  if (input.personalSignHex === undefined && input.personalSignText === undefined) {
    rows.push(riskRow('undecoded'));
    return { rows };
  }
  rows.push(riskRow('personal_sign_opaque'));
  return { rows };
}

export function evaluateSigningRisk(input: RiskInput): RiskResult {
  if (input.method === 'eth_signTypedData_v4' || input.method === 'eth_signTypedData') {
    return evaluateTypedRisk(input);
  }
  if (input.method === 'personal_sign') {
    return evaluatePersonalSignRisk(input);
  }
  if (input.method === 'session_authenticate') {
    return evaluateSiweRisk(input);
  }
  if (input.method !== 'eth_sendTransaction') {
    return { rows: [riskRow('undecoded')] };
  }

  const rows: RiskRow[] = [];
  const { decode } = input;

  if (input.calldataMismatch) {
    rows.push(riskRow('calldata_mismatch'));
  }
  if (input.nativeValueUnreadable) {
    rows.push(riskRow('unreadable_value'));
  }
  if (input.nativeValueWithCalldata) {
    rows.push(riskRow('native_value_with_calldata'));
  }

  const allowance =
    decode.kind === 'approve' ||
    decode.kind === 'increase_allowance' ||
    decode.kind === 'decrease_allowance' ||
    decode.kind === 'permit' ||
    (decode.kind === 'set_approval_for_all' && decode.approved === true);

  if (
    (allowance && decode.amount === maxUint256) ||
    (decode.kind === 'set_approval_for_all' && decode.approved === true) ||
    (decode.kind === 'permit' && decode.approved === true)
  ) {
    rows.push(riskRow(decode.kind === 'permit' ? 'permit_infinite' : 'infinite_approve'));
  }

  if (allowance && spenderUnknown(decode.spender)) {
    rows.push(riskRow('unknown_spender'));
  }

  if (input.chainId !== undefined && normalizeChainId(input.chainId) !== WALLET_CHAIN_ID) {
    rows.push(riskRow('chain_mismatch'));
  }

  if (decode.kind === 'undecoded') {
    rows.push(riskRow('undecoded'));
  }

  if (
    decode.kind === 'native_transfer' &&
    decode.to !== undefined &&
    decode.to.toLowerCase() === ZERO_ADDRESS
  ) {
    rows.push(riskRow('zero_address'));
  }
  if (decode.kind === 'transfer' && decode.to !== undefined && decode.to.toLowerCase() === ZERO_ADDRESS) {
    rows.push(riskRow('zero_address'));
  }
  if (allowance && decode.spender !== undefined && decode.spender.toLowerCase() === ZERO_ADDRESS) {
    rows.push(riskRow('zero_address'));
  }

  return { rows };
}
