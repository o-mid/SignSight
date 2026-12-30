import { readTransactionRequest, readTxValue } from './txRequest';

describe('readTxValue', () => {
  it('reads hex and decimal wei', () => {
    expect(readTxValue('0xde0b6b3a7640000').wei).toBe(10n ** 18n);
    expect(readTxValue('1000000000000000000').wei).toBe(10n ** 18n);
  });

  it('marks a non-numeric value unreadable', () => {
    expect(readTxValue('1 ETH')).toEqual({ present: true, unreadable: true });
  });
});

describe('readTransactionRequest', () => {
  it('uses input when data is missing', () => {
    const tx = readTransactionRequest([{ to: '0xabc', input: '0x095ea7b3' }]);
    expect(tx.calldata).toBe('0x095ea7b3');
    expect(tx.calldataMismatch).toBe(false);
  });

  it('flags a mismatch when data and input differ', () => {
    const tx = readTransactionRequest([
      { data: '0xaaa', input: '0xbbb' },
    ]);
    expect(tx.calldataMismatch).toBe(true);
    expect(tx.calldata).toBeUndefined();
  });
});
