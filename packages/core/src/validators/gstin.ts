const BASE36 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

export function gstinCheck(value: string): boolean {
  const gstin = value.toUpperCase();
  if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/.test(gstin)) {
    return false;
  }

  let sum = 0;
  let factor = 2;

  for (let index = gstin.length - 2; index >= 0; index -= 1) {
    const characterValue = BASE36.indexOf(gstin[index]);
    const product = characterValue * factor;
    sum += Math.floor(product / 36) + (product % 36);
    factor = factor === 2 ? 1 : 2;
  }

  const checkValue = (36 - (sum % 36)) % 36;
  return gstin.at(-1) === BASE36[checkValue];
}
