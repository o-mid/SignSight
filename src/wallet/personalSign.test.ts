import { hexToUtf8, readPersonalSignPayload } from './personalSign';

describe('hexToUtf8', () => {
  it('decodes plain UTF-8 hex', () => {
    expect(hexToUtf8('0x68656c6c6f')).toBe('hello');
  });

  it('returns null for invalid UTF-8', () => {
    expect(hexToUtf8('0xff')).toBeNull();
  });
});

describe('readPersonalSignPayload', () => {
  const address = '0xAb5801a7D398351b8bE11C439e05C5B3259aeC9B';

  it('does not treat the address as the message', () => {
    expect(readPersonalSignPayload([address, '0x68656c6c6f'])?.text).toBe('hello');
    expect(readPersonalSignPayload(['hello', address])?.text).toBe('hello');
  });
});
