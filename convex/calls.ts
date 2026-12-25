import { ConvexError, v } from "convex/values";
import { CALL_MS, MAX_QUESTIONS, MAX_QUESTION_CHARS } from "../src/lib/case";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalMutation, internalQuery, mutation, query, type MutationCtx } from "./_generated/server";
import { CONTRADICTS, GREETING, WRONG } from "./nives";
import { claim, evidence, lang } from "./schema";

const DAILY_CALLS = 300;
const PENDING_MS = 30_000;

export const start = mutation({
  args: { lang },
  handler: async (ctx, args) => {
    const now = Date.now();
    const today = await ctx.db
      .query("calls")
      .withIndex("by_creation_time", (q) => q.gt("_creationTime", now - 86_400_000))
      .take(DAILY_CALLS);
    if (today.length === DAILY_CALLS) throw new ConvexError("busy");
    const call = await ctx.db.insert("calls", {
      lang: args.lang, endsAt: now + CALL_MS, status: "live", found: [], mistakes: 0, questions: 0,
    });
    await ctx.db.insert("lines", { call, who: "nives", text: GREETING[args.lang], claims: [] });
    await ctx.scheduler.runAfter(CALL_MS, internal.calls.expire, { call });
    return call;
  },
});

export const get = query({
  args: { call: v.id("calls") },
  handler: async (ctx, args) => {
    const call = await ctx.db.get(args.call);
    if (!call) return null;
    const lines = await ctx.db.query("lines").withIndex("by_call", (q) => q.eq("call", args.call)).collect();
    return {
      status: call.status, endsAt: call.endsAt, found: call.found, mistakes: call.mistakes,
      thinking: call.pendingSince !== undefined,
      lines: lines.map(({ _id, who, text, caughtBy }) => ({ id: _id, who, text, caughtBy })),
    };
  },
});

async function live(ctx: MutationCtx, id: Id<"calls">) {
  const call = await ctx.db.get(id);
  if (!call || call.status !== "live" || Date.now() > call.endsAt) throw new ConvexError("ended");
  if (call.pendingSince && Date.now() - call.pendingSince < PENDING_MS) throw new ConvexError("thinking");
  return call;
}

export const ask = mutation({
  args: { call: v.id("calls"), text: v.string() },
  handler: async (ctx, args) => {
    const call = await live(ctx, args.call);
    const text = args.text.trim().slice(0, MAX_QUESTION_CHARS);
    if (!text) return;
    if (call.questions >= MAX_QUESTIONS) throw new ConvexError("ended");
    await ctx.db.insert("lines", { call: call._id, who: "player", text, claims: [] });
    await ctx.db.patch(call._id, { questions: call.questions + 1, pendingSince: Date.now() });
    await ctx.scheduler.runAfter(0, internal.voice.reply, { call: call._id });
  },
});

export const confront = mutation({
  args: { line: v.id("lines"), evidence },
  handler: async (ctx, args) => {
    const line = await ctx.db.get(args.line);
    if (!line || line.who !== "nives") throw new ConvexError("ended");
    const call = await live(ctx, line.call);
    if (call.found.includes(args.evidence)) return true;
    if (!line.claims.includes(CONTRADICTS[args.evidence])) {
      await ctx.db.patch(call._id, { mistakes: call.mistakes + 1 });
      await ctx.db.insert("lines", { call: call._id, who: "nives", text: WRONG[call.lang], claims: [] });
      return false;
    }
    await ctx.db.patch(line._id, { caughtBy: args.evidence });
    await ctx.db.patch(call._id, { found: [...call.found, args.evidence], pendingSince: Date.now() });
    await ctx.scheduler.runAfter(0, internal.voice.reply, { call: call._id, confronted: args.evidence });
    return true;
  },
});

export const hangUp = mutation({
  args: { call: v.id("calls") },
  handler: async (ctx, args) => {
    const call = await ctx.db.get(args.call);
    if (call?.status === "live") await ctx.db.patch(call._id, { status: "ended", pendingSince: undefined });
  },
});

export const expire = internalMutation({
  args: { call: v.id("calls") },
  handler: async (ctx, args) => {
    const call = await ctx.db.get(args.call);
    if (call?.status === "live") await ctx.db.patch(call._id, { status: "ended", pendingSince: undefined });
  },
});

export const context = internalQuery({
  args: { call: v.id("calls") },
  handler: async (ctx, args) => {
    const call = await ctx.db.get(args.call);
    if (!call) return null;
    const recent = await ctx.db.query("lines").withIndex("by_call", (q) => q.eq("call", args.call)).order("desc").take(24);
    return { ...call, lines: recent.reverse() };
  },
});

export const answer = internalMutation({
  args: { call: v.id("calls"), text: v.string(), claims: v.array(claim) },
  handler: async (ctx, args) => {
    const call = await ctx.db.get(args.call);
    if (!call || call.status !== "live") return;
    await ctx.db.insert("lines", { ...args, who: "nives" });
    await ctx.db.patch(call._id, {
      pendingSince: undefined,
      status: call.found.length === Object.keys(CONTRADICTS).length ? "solved" : "live",
    });
  },
});
