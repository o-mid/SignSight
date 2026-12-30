import type { RiskRow } from './types';

export function summarizeRisk(rows: RiskRow[], title: string): string {
  const high = rows.filter((row) => row.severity === 'high').map((row) => row.label);
  const medium = rows.filter((row) => row.severity === 'medium').map((row) => row.label);

  if (high.length > 0) {
    return `High risk: ${high.join(', ')}. Read the request before you reject or dry-run. ${title}`;
  }
  if (medium.length > 0) {
    return `Medium risk: ${medium.join(', ')}. ${title}`;
  }
  return `No local risk flags for this request. Still read ${title} before you reject or dry-run.`;
}
