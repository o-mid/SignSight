export type RiskCode =
  | 'infinite_approve'
  | 'chain_mismatch'
  | 'undecoded'
  | 'unknown_spender'
  | 'zero_address'
  | 'personal_sign_opaque'
  | 'typed_chain_mismatch'
  | 'typed_domain_untrusted'
  | 'permit_infinite'
  | 'native_value_with_calldata'
  | 'unreadable_value'
  | 'calldata_mismatch';

export type RiskSeverity = 'high' | 'medium';

export type RiskRow = {
  code: RiskCode;
  label: string;
  severity: RiskSeverity;
};

export type RiskDecodeKind =
  | 'transfer'
  | 'approve'
  | 'increase_allowance'
  | 'decrease_allowance'
  | 'set_approval_for_all'
  | 'permit'
  | 'native_transfer'
  | 'message'
  | 'siwe'
  | 'typed'
  | 'undecoded';

export type RiskInput = {
  method: string;
  chainId?: string;
  decode: {
    kind: RiskDecodeKind;
    to?: string;
    spender?: string;
    amount?: bigint;
    approved?: boolean;
  };
  nativeValueWei?: bigint;
  nativeValueUnreadable?: boolean;
  calldataMismatch?: boolean;
  nativeValueWithCalldata?: boolean;
  personalSignHex?: string;
  personalSignText?: string | null;
  typed?: {
    name?: string;
    verifyingContract?: string;
    chainId?: string;
    primaryType?: string;
    malformed: boolean;
    value?: bigint;
    spender?: string;
    allowed?: boolean;
    permitBatchIncomplete?: boolean;
    permitEntries?: {
      token?: string;
      amount?: bigint;
      spender?: string;
    }[];
  };
  siwe?: {
    domain?: string;
    nonce?: string;
    chain?: string;
    malformed: boolean;
  };
};

export type RiskResult = {
  rows: RiskRow[];
};
