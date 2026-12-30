export type RiskCode =
  | 'infinite_approve'
  | 'chain_mismatch'
  | 'undecoded'
  | 'unknown_spender'
  | 'zero_address'
  | 'personal_sign_opaque'
  | 'typed_chain_mismatch'
  | 'typed_domain_untrusted'
  | 'permit_infinite';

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
