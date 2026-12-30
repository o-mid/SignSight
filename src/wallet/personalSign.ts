const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

export function hexToUtf8(hex: string): string | null {
  const body = hex.startsWith('0x') || hex.startsWith('0X') ? hex.slice(2) : hex;
  if (body.length === 0 || body.length % 2 !== 0) {
    return null;
  }
  if (!/^[0-9a-fA-F]+$/.test(body)) {
    return null;
  }
  const bytes = new Uint8Array(body.length / 2);
  for (let i = 0; i < body.length; i += 2) {
    bytes[i / 2] = Number.parseInt(body.slice(i, i + 2), 16);
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

export function isHexAddress(value: string): boolean {
  return ADDRESS.test(value);
}

export type PersonalSignPayload = {
  raw: string;
  hex?: string;
  text: string | null;
};

export function readPersonalSignPayload(params: unknown): PersonalSignPayload | undefined {
  if (!Array.isArray(params) || params.length === 0) {
    return undefined;
  }

  const strings = params.filter((item): item is string => typeof item === 'string');
  if (strings.length === 0) {
    return undefined;
  }

  const message =
    strings.find((item) => !isHexAddress(item)) ??
    strings.find((item) => item.startsWith('0x') || item.startsWith('0X'));
  if (message === undefined) {
    return undefined;
  }

  if (message.startsWith('0x') || message.startsWith('0X')) {
    return {
      raw: message,
      hex: message,
      text: hexToUtf8(message),
    };
  }

  return {
    raw: message,
    text: message.length > 0 ? message : null,
  };
}
