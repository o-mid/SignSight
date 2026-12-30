import { summarizeRisk } from './summarizeRisk';

describe('summarizeRisk', () => {
  it('names high-risk labels and never calls the request safe', () => {
    const text = summarizeRisk(
      [
        { code: 'infinite_approve', label: 'Unlimited approval', severity: 'high' },
        { code: 'unknown_spender', label: 'Unknown spender', severity: 'high' },
      ],
      'Approve USDT',
    );
    expect(text).toContain('Unlimited approval');
    expect(text).toContain('Unknown spender');
    expect(text).not.toMatch(/safe|no risk|looks fine|harmless/i);
  });

  it('says there are no local flags without calling the request safe', () => {
    const text = summarizeRisk([], 'hello');
    expect(text).toContain('No local risk flags');
    expect(text).not.toMatch(/\bsafe\b|no risk|looks fine|harmless/i);
  });
});
