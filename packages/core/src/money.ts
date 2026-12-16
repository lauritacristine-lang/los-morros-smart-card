export const toCents = (n: number) => Math.round(Number(n) * 100);
export const fromCents = (c: number) => Math.round(c) / 100;
export const pct = (cents: number, percent: number) => Math.round((cents * percent) / 100);
