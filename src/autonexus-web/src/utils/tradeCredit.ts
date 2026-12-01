export const creditLine = /^Crédito da troca: R\$ (\d+(?:\.\d{3})*),([0-9]{2})[ \t]*$/m;

export function tradeCreditFromDescription(description: string): number | null {
  const match = description.match(creditLine);
  return match ? Number(match[1].replaceAll('.', '') + '.' + match[2]) : null;
}

