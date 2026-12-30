import { encodeFunctionData, maxUint256 } from 'viem';
import { WALLET_CHAIN_ID } from '../decode/chainId';
import { erc20Abi } from '../decode/erc20Abi';
import { buildReview } from './buildReview';

const USDT = '0x7169D38820dfd117C3FA1f22a697dBA58d90BA06';
const SPENDER = '0x68b3465833fb72A70ecDF485E0e4C7bD8665Fc45';
const OWNER = '0xAb5801a7D398351b8bE11C439e05C5B3259aeC9B';

function codesOf(review: ReturnType<typeof buildReview>): string[] {
  return review.risks.map((row) => row.code);
}

function permitPayload(overrides: {
  chainId?: number | string;
  verifyingContract?: string;
  value?: string;
  allowed?: boolean;
  primaryType?: string;
  types?: Record<string, unknown>;
  message?: Record<string, unknown>;
}): Record<string, unknown> {
  return {
    types: overrides.types ?? {
      EIP712Domain: [
        { name: 'name', type: 'string' },
        { name: 'version', type: 'string' },
        { name: 'chainId', type: 'uint256' },
        { name: 'verifyingContract', type: 'address' },
      ],
      Permit: [
        { name: 'owner', type: 'address' },
        { name: 'spender', type: 'address' },
        { name: 'value', type: 'uint256' },
        { name: 'nonce', type: 'uint256' },
        { name: 'deadline', type: 'uint256' },
      ],
    },
    primaryType: overrides.primaryType ?? 'Permit',
    domain: {
      name: 'USDT',
      version: '1',
      chainId: overrides.chainId ?? 11155111,
      verifyingContract: overrides.verifyingContract ?? USDT,
    },
    message: overrides.message ?? {
      owner: OWNER,
      spender: SPENDER,
      value: overrides.value ?? '1',
      nonce: '0',
      deadline: '1735689600',
    },
  };
}

describe('buildReview eth_sendTransaction', () => {
  it('flags an infinite USDT approve and does not call it safe', () => {
    const data = encodeFunctionData({
      abi: erc20Abi,
      functionName: 'approve',
      args: [SPENDER, maxUint256],
    });
    const review = buildReview({
      method: 'eth_sendTransaction',
      chainId: WALLET_CHAIN_ID,
      params: [{ to: USDT, data }],
    });
    expect(review.title).toBe('Approve USDT');
    expect(codesOf(review)).toEqual(['infinite_approve', 'unknown_spender']);
    expect(review.plainSummary).toMatch(/High risk/);
    expect(review.plainSummary).not.toMatch(/safe|no risk|looks fine|harmless/i);
  });

  it('decodes setApprovalForAll instead of treating it as a plain transfer', () => {
    const data = encodeFunctionData({
      abi: erc20Abi,
      functionName: 'setApprovalForAll',
      args: [SPENDER, true],
    });
    const review = buildReview({
      method: 'eth_sendTransaction',
      chainId: WALLET_CHAIN_ID,
      params: [{ to: USDT, data }],
    });
    expect(review.title).toBe('Approve all USDT');
    expect(codesOf(review)).toEqual(['infinite_approve', 'unknown_spender']);
  });

  it('decodes ERC-2612 permit calldata and flags an unlimited value', () => {
    const data = encodeFunctionData({
      abi: erc20Abi,
      functionName: 'permit',
      args: [
        OWNER,
        SPENDER,
        maxUint256,
        1735689600n,
        27,
        `0x${'11'.repeat(32)}`,
        `0x${'22'.repeat(32)}`,
      ],
    });
    const review = buildReview({
      method: 'eth_sendTransaction',
      chainId: WALLET_CHAIN_ID,
      params: [{ to: USDT, data }],
    });
    expect(review.title).toBe('Permit USDT');
    expect(codesOf(review)).toContain('permit_infinite');
    expect(codesOf(review)).toContain('unknown_spender');
  });

  it('shows a plain ETH send with recipient and amount instead of Could not decode', () => {
    const review = buildReview({
      method: 'eth_sendTransaction',
      chainId: WALLET_CHAIN_ID,
      params: [{ to: OWNER, value: '0xde0b6b3a7640000' }],
    });
    expect(review.title).toBe('Send ETH');
    expect(review.fields).toEqual([
      { label: 'Recipient', value: OWNER },
      { label: 'Amount', value: '1 ETH' },
    ]);
    expect(codesOf(review)).not.toContain('undecoded');
  });

  it('shows recipient and amount when a plain ETH send has empty data', () => {
    const review = buildReview({
      method: 'eth_sendTransaction',
      chainId: WALLET_CHAIN_ID,
      params: [{ to: OWNER, data: '0x', value: '0xde0b6b3a7640000' }],
    });
    expect(review.title).toBe('Send ETH');
    expect(review.fields).toEqual([
      { label: 'Recipient', value: OWNER },
      { label: 'Amount', value: '1 ETH' },
    ]);
    expect(codesOf(review)).not.toContain('undecoded');
  });

  it('flags 1 ETH sent with ERC-20 transfer calldata', () => {
    const data = encodeFunctionData({
      abi: erc20Abi,
      functionName: 'transfer',
      args: [OWNER, 1_000_000n],
    });
    const review = buildReview({
      method: 'eth_sendTransaction',
      chainId: WALLET_CHAIN_ID,
      params: [{ to: USDT, data, value: '1000000000000000000' }],
    });
    expect(review.title).toBe('Transfer USDT');
    expect(codesOf(review)).toContain('native_value_with_calldata');
    expect(review.plainSummary).not.toMatch(/No local risk flags/);
    expect(review.fields).toEqual(
      expect.arrayContaining([
        { label: 'Token contract', value: USDT },
        { label: 'Recipient', value: OWNER },
        { label: 'Amount', value: '1000000' },
        { label: 'ETH value', value: '1 ETH' },
      ]),
    );
  });

  it('flags an unreadable transaction value as high risk', () => {
    const review = buildReview({
      method: 'eth_sendTransaction',
      chainId: WALLET_CHAIN_ID,
      params: [{ to: OWNER, value: 'not-a-number' }],
    });
    expect(codesOf(review)).toContain('unreadable_value');
    expect(review.risks.find(row => row.code === 'unreadable_value')?.severity).toBe('high');
  });

  it('shows spender, token contract, and Unlimited for an approve', () => {
    const data = encodeFunctionData({
      abi: erc20Abi,
      functionName: 'approve',
      args: [SPENDER, maxUint256],
    });
    const review = buildReview({
      method: 'eth_sendTransaction',
      chainId: WALLET_CHAIN_ID,
      params: [{ to: USDT, data }],
    });
    expect(review.fields).toEqual([
      { label: 'Token contract', value: USDT },
      { label: 'Spender', value: SPENDER },
      { label: 'Amount', value: 'Unlimited' },
    ]);
  });

  it('shows spender, token contract, and amount for allowance changes', () => {
    const increase = encodeFunctionData({
      abi: erc20Abi,
      functionName: 'increaseAllowance',
      args: [SPENDER, 7n],
    });
    const decrease = encodeFunctionData({
      abi: erc20Abi,
      functionName: 'decreaseAllowance',
      args: [SPENDER, 3n],
    });
    const increaseReview = buildReview({
      method: 'eth_sendTransaction',
      chainId: WALLET_CHAIN_ID,
      params: [{ to: USDT, data: increase }],
    });
    const decreaseReview = buildReview({
      method: 'eth_sendTransaction',
      chainId: WALLET_CHAIN_ID,
      params: [{ to: USDT, data: decrease }],
    });
    expect(increaseReview.fields).toEqual([
      { label: 'Token contract', value: USDT },
      { label: 'Spender', value: SPENDER },
      { label: 'Amount', value: '7' },
    ]);
    expect(decreaseReview.fields).toEqual([
      { label: 'Token contract', value: USDT },
      { label: 'Spender', value: SPENDER },
      { label: 'Amount', value: '3' },
    ]);
  });

  it('shows spender, token contract, and amount for permit calldata', () => {
    const data = encodeFunctionData({
      abi: erc20Abi,
      functionName: 'permit',
      args: [
        OWNER,
        SPENDER,
        11n,
        1735689600n,
        27,
        `0x${'11'.repeat(32)}`,
        `0x${'22'.repeat(32)}`,
      ],
    });
    const review = buildReview({
      method: 'eth_sendTransaction',
      chainId: WALLET_CHAIN_ID,
      params: [{ to: USDT, data }],
    });
    expect(review.fields).toEqual([
      { label: 'Token contract', value: USDT },
      { label: 'Spender', value: SPENDER },
      { label: 'Amount', value: '11' },
    ]);
  });

  it('shows operator, token contract, and Unlimited for setApprovalForAll', () => {
    const data = encodeFunctionData({
      abi: erc20Abi,
      functionName: 'setApprovalForAll',
      args: [SPENDER, true],
    });
    const review = buildReview({
      method: 'eth_sendTransaction',
      chainId: WALLET_CHAIN_ID,
      params: [{ to: USDT, data }],
    });
    expect(review.fields).toEqual([
      { label: 'Token contract', value: USDT },
      { label: 'Operator', value: SPENDER },
      { label: 'Amount', value: 'Unlimited' },
    ]);
  });

  it('does not treat trailing calldata bytes as a full decode', () => {
    const data = encodeFunctionData({
      abi: erc20Abi,
      functionName: 'transfer',
      args: [OWNER, 1_000_000n],
    });
    const review = buildReview({
      method: 'eth_sendTransaction',
      chainId: WALLET_CHAIN_ID,
      params: [{ to: USDT, data: `${data}deadbeef` }],
    });
    expect(review.title).toBe('Could not decode');
    expect(codesOf(review)).toContain('undecoded');
  });

  it('decodes calldata from the input field', () => {
    const input = encodeFunctionData({
      abi: erc20Abi,
      functionName: 'approve',
      args: [SPENDER, 5n],
    });
    const review = buildReview({
      method: 'eth_sendTransaction',
      chainId: WALLET_CHAIN_ID,
      params: [{ to: USDT, input }],
    });
    expect(review.title).toBe('Approve USDT');
    expect(review.fields).toEqual(
      expect.arrayContaining([{ label: 'Spender', value: SPENDER }]),
    );
  });

  it('marks high risk when data and input differ', () => {
    const data = encodeFunctionData({
      abi: erc20Abi,
      functionName: 'transfer',
      args: [OWNER, 1n],
    });
    const input = encodeFunctionData({
      abi: erc20Abi,
      functionName: 'approve',
      args: [SPENDER, 1n],
    });
    const review = buildReview({
      method: 'eth_sendTransaction',
      chainId: WALLET_CHAIN_ID,
      params: [{ to: USDT, data, input }],
    });
    expect(review.title).toBe('Could not decode');
    expect(codesOf(review)).toContain('calldata_mismatch');
  });

  it('marks unknown calldata as Could not decode with high severity', () => {
    const review = buildReview({
      method: 'eth_sendTransaction',
      chainId: WALLET_CHAIN_ID,
      params: [{ to: USDT, data: '0xdeadbeef' }],
    });
    expect(review.title).toBe('Could not decode');
    expect(review.risks).toEqual([
      { code: 'undecoded', label: 'Could not decode', severity: 'high' },
    ]);
    expect(review.plainSummary).toMatch(/Could not decode/);
    expect(review.plainSummary).not.toMatch(/safe|no risk|looks fine|harmless/i);
  });
});

describe('buildReview personal_sign', () => {
  it('shows a UTF-8 message and does not flag Could not decode', () => {
    const review = buildReview({
      method: 'personal_sign',
      chainId: WALLET_CHAIN_ID,
      params: ['0x68656c6c6f', OWNER],
    });
    expect(review.title).toBe('hello');
    expect(codesOf(review)).toEqual([]);
  });

  it('reads the message when the address is the first param', () => {
    const review = buildReview({
      method: 'personal_sign',
      chainId: WALLET_CHAIN_ID,
      params: [OWNER, '0x68656c6c6f'],
    });
    expect(review.title).toBe('hello');
    expect(codesOf(review)).not.toContain('undecoded');
  });

  it('reads a plain UTF-8 string that is not hex', () => {
    const review = buildReview({
      method: 'personal_sign',
      chainId: WALLET_CHAIN_ID,
      params: ['Sign in to the demo', OWNER],
    });
    expect(review.title).toBe('Sign in to the demo');
    expect(codesOf(review)).toEqual([]);
  });

  it('flags opaque personal_sign bytes without calling them safe', () => {
    const review = buildReview({
      method: 'personal_sign',
      chainId: WALLET_CHAIN_ID,
      params: ['0xff', OWNER],
    });
    expect(codesOf(review)).toContain('personal_sign_opaque');
    expect(review.plainSummary).not.toMatch(/safe|no risk|looks fine|harmless/i);
  });
});

describe('buildReview typed data', () => {
  it('lists every PermitBatch entry or marks the request high risk', () => {
    const listed = buildReview({
      method: 'eth_signTypedData_v4',
      chainId: WALLET_CHAIN_ID,
      params: [
        OWNER,
        JSON.stringify({
          types: {
            PermitBatch: [
              { name: 'details', type: 'PermitDetails[]' },
              { name: 'spender', type: 'address' },
              { name: 'sigDeadline', type: 'uint256' },
            ],
            PermitDetails: [
              { name: 'token', type: 'address' },
              { name: 'amount', type: 'uint160' },
              { name: 'expiration', type: 'uint48' },
              { name: 'nonce', type: 'uint48' },
            ],
          },
          primaryType: 'PermitBatch',
          domain: {
            name: 'Permit2',
            chainId: 11155111,
            verifyingContract: '0x000000000022D473030F116dDEE9F6B43aC78BA3',
          },
          message: {
            details: [
              { token: USDT, amount: '5', expiration: '1', nonce: '0' },
              { token: OWNER, amount: '9', expiration: '1', nonce: '1' },
            ],
            spender: SPENDER,
            sigDeadline: '1735689600',
          },
        }),
      ],
    });
    expect(listed.fields).toEqual(
      expect.arrayContaining([
        { label: 'Permit 1 token', value: USDT },
        { label: 'Permit 1 amount', value: '5' },
        { label: 'Permit 2 token', value: OWNER },
        { label: 'Permit 2 amount', value: '9' },
      ]),
    );

    const incomplete = buildReview({
      method: 'eth_signTypedData_v4',
      chainId: WALLET_CHAIN_ID,
      params: [
        OWNER,
        JSON.stringify({
          types: {
            PermitBatch: [{ name: 'spender', type: 'address' }],
          },
          primaryType: 'PermitBatch',
          domain: {
            name: 'Permit2',
            chainId: 11155111,
            verifyingContract: '0x000000000022D473030F116dDEE9F6B43aC78BA3',
          },
          message: { spender: SPENDER },
        }),
      ],
    });
    expect(incomplete.title).toBe('Could not decode');
    expect(codesOf(incomplete)).toContain('undecoded');
  });

  it('flags a known-token Permit spender instead of showing an empty risk list', () => {
    const review = buildReview({
      method: 'eth_signTypedData_v4',
      chainId: WALLET_CHAIN_ID,
      params: [OWNER, JSON.stringify(permitPayload({}))],
    });
    expect(review.title).toBe('Permit USDT');
    expect(codesOf(review)).toContain('unknown_spender');
    expect(review.fields).toEqual(
      expect.arrayContaining([
        { label: 'Token contract', value: USDT },
        { label: 'Spender', value: SPENDER },
        { label: 'Amount', value: '1' },
      ]),
    );
  });

  it('parses typed data when the payload is the first param', () => {
    const review = buildReview({
      method: 'eth_signTypedData_v4',
      chainId: WALLET_CHAIN_ID,
      params: [JSON.stringify(permitPayload({})), OWNER],
    });
    expect(review.title).toBe('Permit USDT');
    expect(review.typed?.malformed).toBe(false);
  });

  it('treats DAI allowed:true as an unlimited permit', () => {
    const review = buildReview({
      method: 'eth_signTypedData_v4',
      chainId: WALLET_CHAIN_ID,
      params: [
        OWNER,
        JSON.stringify(
          permitPayload({
            types: {
              Permit: [
                { name: 'holder', type: 'address' },
                { name: 'spender', type: 'address' },
                { name: 'nonce', type: 'uint256' },
                { name: 'expiry', type: 'uint256' },
                { name: 'allowed', type: 'bool' },
              ],
            },
            message: {
              holder: OWNER,
              spender: SPENDER,
              nonce: '0',
              expiry: '1735689600',
              allowed: true,
            },
          }),
        ),
      ],
    });
    expect(review.title).toBe('Permit USDT');
    expect(codesOf(review)).toContain('permit_infinite');
  });

  it('flags Permit2 max uint160 as an unlimited permit', () => {
    const review = buildReview({
      method: 'eth_signTypedData_v4',
      chainId: WALLET_CHAIN_ID,
      params: [
        OWNER,
        JSON.stringify({
          types: {
            PermitSingle: [
              { name: 'details', type: 'PermitDetails' },
              { name: 'spender', type: 'address' },
              { name: 'sigDeadline', type: 'uint256' },
            ],
            PermitDetails: [
              { name: 'token', type: 'address' },
              { name: 'amount', type: 'uint160' },
              { name: 'expiration', type: 'uint48' },
              { name: 'nonce', type: 'uint48' },
            ],
          },
          primaryType: 'PermitSingle',
          domain: {
            name: 'Permit2',
            chainId: 11155111,
            verifyingContract: '0x000000000022D473030F116dDEE9F6B43aC78BA3',
          },
          message: {
            details: {
              token: USDT,
              amount: '1461501637330902918203684832716283019655932542975',
              expiration: '1735689600',
              nonce: '0',
            },
            spender: SPENDER,
            sigDeadline: '1735689600',
          },
        }),
      ],
    });
    expect(codesOf(review)).toContain('permit_infinite');
    expect(codesOf(review)).toContain('typed_domain_untrusted');
    expect(codesOf(review)).toContain('unknown_spender');
  });

  it('flags typed data with a missing chain id', () => {
    const payload = permitPayload({});
    (payload.domain as Record<string, unknown>).chainId = undefined;
    delete (payload.domain as Record<string, unknown>).chainId;
    const review = buildReview({
      method: 'eth_signTypedData_v4',
      chainId: WALLET_CHAIN_ID,
      params: [OWNER, JSON.stringify(payload)],
    });
    expect(codesOf(review)).toContain('typed_chain_mismatch');
  });

  it('accepts a hex Sepolia chain id', () => {
    const review = buildReview({
      method: 'eth_signTypedData_v4',
      chainId: WALLET_CHAIN_ID,
      params: [OWNER, JSON.stringify(permitPayload({ chainId: '0xaa36a7' }))],
    });
    expect(codesOf(review)).not.toContain('typed_chain_mismatch');
  });

  it('marks malformed typed data as Could not decode', () => {
    const review = buildReview({
      method: 'eth_signTypedData_v4',
      chainId: WALLET_CHAIN_ID,
      params: [OWNER, '{"primaryType":"Permit"}'],
    });
    expect(review.title).toBe('Could not decode');
    expect(codesOf(review)).toEqual(['undecoded']);
  });
});

describe('buildReview SIWE and unknown methods', () => {
  it('titles a SIWE request and flags chain 1', () => {
    const review = buildReview({
      method: 'session_authenticate',
      siweFields: {
        domain: 'login.xyz',
        address: OWNER,
        statement: 'Sign in.',
        uri: 'https://login.xyz',
        chain: '1',
        nonce: '32891757',
        issuedAt: '2021-09-30T16:25:24.000Z',
        expiration: undefined,
      },
    });
    expect(review.title).toBe('Sign in to login.xyz');
    expect(codesOf(review)).toContain('chain_mismatch');
  });

  it('marks an unknown method as Could not decode', () => {
    const review = buildReview({
      method: 'eth_sign',
      chainId: WALLET_CHAIN_ID,
      params: [OWNER, '0x68656c6c6f'],
    });
    expect(review.title).toBe('Could not decode');
    expect(codesOf(review)).toEqual(['undecoded']);
    expect(review.plainSummary).not.toMatch(/safe|no risk|looks fine|harmless/i);
  });
});
