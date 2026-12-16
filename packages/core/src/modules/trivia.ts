import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { diningTables, triviaEntries, triviaGames, triviaQuestions } from "@fro/db";
import { AppError, notFound } from "../errors";
import { audit, emit } from "../events";
import { guard, requireModule } from "../permissions";
import { parse, triviaAnswerIn, triviaOpenIn, triviaQuestionIn } from "../schemas";
import { inBranch, scope, type TenantContext } from "../tenant";
import { creditTrivia } from "./loyalty";

const g = (ctx: TenantContext) => guard(ctx, "trivia", "trivia:manage");
export const QUESTIONS_PER_GAME = 5;

export async function listQuestions(ctx: TenantContext) {
  g(ctx);
  return ctx.db.select().from(triviaQuestions).where(inBranch(ctx, triviaQuestions)).orderBy(asc(triviaQuestions.question));
}
export async function createQuestion(ctx: TenantContext, input: unknown) {
  g(ctx);
  const data = parse(triviaQuestionIn, input);
  const [q] = await ctx.db.insert(triviaQuestions).values({ ...data, ...scope(ctx) }).returning();
  return q;
}
export async function setQuestionActive(ctx: TenantContext, id: string, active: boolean) {
  g(ctx);
  const [q] = await ctx.db.update(triviaQuestions).set({ active: !!active }).where(and(inBranch(ctx, triviaQuestions), eq(triviaQuestions.id, id))).returning();
  if (!q) throw notFound("Pregunta");
  return q;
}
export async function deleteQuestion(ctx: TenantContext, id: string) {
  g(ctx);
  const r = await ctx.db.delete(triviaQuestions).where(and(inBranch(ctx, triviaQuestions), eq(triviaQuestions.id, id))).returning({ id: triviaQuestions.id });
  if (!r.length) throw notFound("Pregunta");
  return { id };
}

export async function currentGame(ctx: TenantContext) {
  requireModule(ctx, "trivia");
  const [game] = await ctx.db.select().from(triviaGames).where(and(inBranch(ctx, triviaGames), eq(triviaGames.status, "open")));
  return game ?? null;
}

export async function openGame(ctx: TenantContext, input: unknown) {
  g(ctx);
  const { prizePoints } = parse(triviaOpenIn, input);
  if (await currentGame(ctx)) throw new AppError("CONFLICT", "Ya hay una trivia en curso");
  const active = await ctx.db.select({ id: triviaQuestions.id }).from(triviaQuestions).where(and(inBranch(ctx, triviaQuestions), eq(triviaQuestions.active, true)));
  if (active.length < QUESTIONS_PER_GAME) throw new AppError("CONFLICT", `Necesitas al menos ${QUESTIONS_PER_GAME} preguntas activas`);
  const picked = [...active].sort(() => Math.random() - 0.5).slice(0, QUESTIONS_PER_GAME).map((q) => q.id);
  const [game] = await ctx.db.insert(triviaGames).values({ ...scope(ctx), prizePoints, questionIds: picked }).returning();
  await audit(ctx.db, ctx, "open", "trivia_game", game.id);
  return game;
}

export async function ranking(ctx: TenantContext, gameId: string) {
  requireModule(ctx, "trivia");
  return ctx.db.select({ tableId: triviaEntries.tableId, number: diningTables.number, score: triviaEntries.score, answeredAt: triviaEntries.answeredAt })
    .from(triviaEntries).innerJoin(diningTables, eq(diningTables.id, triviaEntries.tableId))
    .where(and(eq(triviaEntries.gameId, gameId), eq(triviaEntries.organizationId, ctx.organizationId)))
    .orderBy(desc(triviaEntries.score), asc(triviaEntries.answeredAt));
}

export async function finishGame(ctx: TenantContext) {
  g(ctx);
  const game = await currentGame(ctx);
  if (!game) throw new AppError("CONFLICT", "No hay trivia en curso");
  await ctx.db.update(triviaGames).set({ status: "finished", finishedAt: new Date() }).where(eq(triviaGames.id, game.id));
  const rank = await ranking(ctx, game.id);
  const winner = rank[0] ?? null;
  // El premio se acredita a la tarjeta ligada a la mesa ganadora (si fidelización está activa).
  let credited = false;
  if (winner) {
    await emit(ctx.db, ctx, "trivia.won", { gameId: game.id, tableId: winner.tableId, points: game.prizePoints });
    credited = !!(await creditTrivia(ctx, winner.tableId, game.prizePoints, game.id));
  }
  return { game, winner, ranking: rank, credited };
}

export async function lastFinishedGame(ctx: TenantContext) {
  requireModule(ctx, "trivia");
  const [game] = await ctx.db.select().from(triviaGames).where(and(inBranch(ctx, triviaGames), eq(triviaGames.status, "finished"))).orderBy(desc(triviaGames.finishedAt)).limit(1);
  return game ? { game, ranking: await ranking(ctx, game.id) } : null;
}

/** Preguntas de la partida abierta, sin la respuesta correcta (para el cliente) */
export async function publicGame(ctx: TenantContext) {
  const game = await currentGame(ctx);
  if (!game) return null;
  const qs = await ctx.db.select().from(triviaQuestions).where(inArray(triviaQuestions.id, game.questionIds));
  return { id: game.id, prizePoints: game.prizePoints, questions: game.questionIds.map((id) => qs.find((q) => q.id === id)).filter(Boolean).map((q) => ({ id: q!.id, question: q!.question, options: q!.options })) };
}

export async function submitAnswers(ctx: TenantContext, tableId: string, input: unknown) {
  const game = await currentGame(ctx);
  if (!game) throw new AppError("CONFLICT", "No hay trivia en curso");
  const { answers } = parse(triviaAnswerIn, input);
  const qs = await ctx.db.select().from(triviaQuestions).where(inArray(triviaQuestions.id, game.questionIds));
  const score = answers.filter((a) => game.questionIds.includes(a.questionId) && qs.find((q) => q.id === a.questionId)?.correctIndex === a.optionIndex).length;
  try {
    const [e] = await ctx.db.insert(triviaEntries).values({ organizationId: ctx.organizationId, gameId: game.id, tableId, score }).returning();
    return { score: e.score, total: game.questionIds.length };
  } catch {
    throw new AppError("CONFLICT", "Tu mesa ya respondió esta trivia");
  }
}
