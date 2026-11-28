import 'server-only';
import { prisma } from '@/lib/db';

/** USD per million tokens (Claude API list prices). Cache writes are billed as input here — a slight overestimate. */
const PRICES: Record<string, { input: number; output: number; cacheRead: number }> = {
  'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.1 },
  'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.2 },
};

export interface TurnUsage {
  input: number;
  output: number;
  cacheRead: number;
}

export function costUsd(model: string, u: TurnUsage) {
  const p = PRICES[model] ?? PRICES['claude-opus-5-5']!;
  return (u.input * p.input + u.output * p.output + u.cacheRead * p.cacheRead) / 1_000_000;
}

export const monthKeyNow = () => new Date().toISOString().slice(0, 7);

export async function recordUsage(userId: string, model: string, u: TurnUsage, usdToZar: number) {
  const zar = costUsd(model, u) * usdToZar;
  const month = monthKeyNow();
  await prisma.advisorUsage.upsert({
    where: { userId_month: { userId, month } },
    create: { userId, month, inputTokens: u.input, outputTokens: u.output, cacheReadTokens: u.cacheRead, costZar: zar, requests: 1 },
    update: { inputTokens: { increment: u.input }, outputTokens: { increment: u.output }, cacheReadTokens: { increment: u.cacheRead }, costZar: { increment: zar }, requests: { increment: 1 } },
  });
}

/** Company-wide spend this month, against the Admin's monthly budget (brief §11.5). */
export async function monthSpendZar(month = monthKeyNow()) {
  const rows = await prisma.advisorUsage.aggregate({ where: { month }, _sum: { costZar: true } });
  return Number(rows._sum.costZar ?? 0);
}
