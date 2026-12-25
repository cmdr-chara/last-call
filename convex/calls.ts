import { ConvexError, v } from "convex/values";
import { GAME_MS, MAX_QUESTION_CHARS, PEOPLE, type Person } from "../src/lib/case";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, internalQuery, mutation, query, type MutationCtx } from "./_generated/server";
import { claim, evidence, lang, suspect } from "./schema";
import {
  AGAIN, broken, endingFor, EVIDENCE, FACTS, FED_UP, GOSSIP_TO, GREETING, LIES, START_DOCS, TULLIO_CALLS, WARNED, WRONG,
  type Claim, type EvidenceId,
} from "./story";

const DAILY_GAMES = 100;
const MAX_CALLS = 40;
const MAX_QUESTIONS = 120;
const PENDING_MS = 30_000;
const RING_DELAY_MS = 5_000;
const PATIENCE = 3;

type Line = Pick<Doc<"lines">, "person" | "who" | "text"> & { claims?: Claim[] };
const say = (ctx: MutationCtx, game: Doc<"games">, line: Line, callNumber = game.callNumber) =>
  ctx.db.insert("lines", { claims: [], caughtBy: [], game: game._id, callNumber, ...line });

export const start = mutation({
  args: { lang },
  handler: async (ctx, args) => {
    const now = Date.now();
    const today = await ctx.db
      .query("games")
      .withIndex("by_creation_time", (q) => q.gt("_creationTime", now - 86_400_000))
      .take(DAILY_GAMES);
    if (today.length === DAILY_GAMES) throw new ConvexError("busy");
    const game = await ctx.db.insert("games", {
      lang: args.lang, endsAt: now + GAME_MS, status: "live", found: [], docs: START_DOCS, events: [],
      callNumber: 0, mistakes: 0, questions: 0,
    });
    await ctx.scheduler.runAfter(GAME_MS, internal.calls.expire, { game });
    return game;
  },
});

export const get = query({
  args: { game: v.id("games") },
  handler: async (ctx, args) => {
    const game = await ctx.db.get(args.game);
    if (!game) return null;
    const lines = await ctx.db.query("lines").withIndex("by_game", (q) => q.eq("game", args.game)).collect();
    const firstLie = game.found.length === 0 && lines.find((line) => line.person === game.active && line.claims.some((id) => game.docs.includes(LIES[id].proof)));
    return {
      guide: firstLie ? { line: firstLie._id, doc: LIES[firstLie.claims.find((id) => game.docs.includes(LIES[id].proof))!].proof } : undefined,
      status: game.status, endsAt: game.endsAt, mistakes: game.mistakes,
      active: game.active, ringing: game.ringing, callNumber: game.callNumber,
      found: game.found.length, lies: Object.keys(LIES).length,
      thinking: game.pendingSince !== undefined,
      docs: game.docs.map((id) => ({
        id, title: EVIDENCE[id].title[game.lang], note: EVIDENCE[id].note[game.lang],
        rows: EVIDENCE[id].rows.map(([label, value]) => [label[game.lang], value[game.lang]] as const),
      })),
      ending: game.accused && endingFor(game.accused, game.found),
      lines: lines.map(({ _id, person, who, text, caughtBy, callNumber }) => ({ id: _id, person, who, text, caughtBy, callNumber })),
    };
  },
});

async function live(ctx: MutationCtx, id: Id<"games">) {
  const game = await ctx.db.get(id);
  if (!game || game.status !== "live") throw new ConvexError("ended");
  return game;
}

async function onPhone(ctx: MutationCtx, id: Id<"games">) {
  const game = await live(ctx, id);
  if (!game.active) throw new ConvexError("no_call");
  if (game.pendingSince && Date.now() - game.pendingSince < PENDING_MS) throw new ConvexError("thinking");
  return { ...game, active: game.active };
}

async function connect(ctx: MutationCtx, game: Doc<"games">, person: Person, line: Line) {
  const callNumber = game.callNumber + 1;
  if (callNumber > MAX_CALLS) throw new ConvexError("ended");
  await ctx.db.patch(game._id, { active: person, callNumber, ringing: undefined, pendingSince: undefined, callMistakes: 0 });
  await say(ctx, game, line, callNumber);
}

async function endCall(ctx: MutationCtx, game: Doc<"games">) {
  if (!game.active) return;
  await ctx.db.patch(game._id, { active: undefined, pendingSince: undefined });
  if (game.status !== "live") return;
  if (game.active !== "ada") {
    await ctx.scheduler.runAfter(0, internal.voice.gossip, { game: game._id, from: game.active, callNumber: game.callNumber });
  }
  await ctx.scheduler.runAfter(RING_DELAY_MS, internal.calls.ring, { game: game._id });
}

export const dial = mutation({
  args: { game: v.id("games"), person: suspect },
  handler: async (ctx, args) => {
    const game = await live(ctx, args.game);
    if (game.active) throw new ConvexError("on_phone");
    const { person } = args;
    const warned = await ctx.db
      .query("gossip")
      .withIndex("by_game_and_to", (q) => q.eq("game", game._id).eq("to", person))
      .first();
    const heard = `heard_${person}`;
    const first = !game.events.includes(`called_${person}`);
    const greeting = warned && !game.events.includes(heard) ? WARNED[person] : first ? GREETING[person] : AGAIN[person];
    await ctx.db.patch(game._id, { events: [...new Set([...game.events, `called_${person}`, ...(warned ? [heard] : [])])] });
    await connect(ctx, game, person, { person, who: "person", text: greeting[game.lang] });
  },
});

export const pickUp = mutation({
  args: { game: v.id("games") },
  handler: async (ctx, args) => {
    const game = await live(ctx, args.game);
    if (game.active || !game.ringing) throw new ConvexError("no_call");
    const person = game.ringing;
    if (person === "ada") {
      await ctx.db.patch(game._id, { events: [...game.events, "ada_call"], docs: [...game.docs, "card"] });
      await connect(ctx, game, person, { person, who: "person", text: GREETING.ada[game.lang] });
    } else {
      await ctx.db.patch(game._id, { events: [...game.events, "tullio_call", "called_tullio"] });
      const claims = (["saw_ferri", "just_bassi"] as const).filter((id) => !game.found.includes(id));
      await connect(ctx, game, person, { person, who: "person", text: TULLIO_CALLS[game.lang], claims });
    }
  },
});

export const ask = mutation({
  args: { game: v.id("games"), text: v.string() },
  handler: async (ctx, args) => {
    const game = await onPhone(ctx, args.game);
    const text = args.text.trim().slice(0, MAX_QUESTION_CHARS);
    if (!text) return;
    if (game.questions >= MAX_QUESTIONS) throw new ConvexError("ended");
    await say(ctx, game, { person: game.active, who: "player", text });
    await ctx.db.patch(game._id, { questions: game.questions + 1, pendingSince: Date.now() });
    await ctx.scheduler.runAfter(0, internal.voice.reply, { game: game._id, callNumber: game.callNumber });
  },
});

export const confront = mutation({
  args: { line: v.id("lines"), evidence },
  handler: async (ctx, args) => {
    const line = await ctx.db.get(args.line);
    if (!line || line.who !== "person") throw new ConvexError("no_call");
    const game = await onPhone(ctx, line.game);
    if (line.person !== game.active) throw new ConvexError("other_person");
    if (!game.docs.includes(args.evidence)) throw new ConvexError("ended");
    const caught = line.claims.find((id) => LIES[id].proof === args.evidence && !game.found.includes(id));
    if (!caught) {
      const callMistakes = (game.callMistakes ?? 0) + 1;
      const fedUp = callMistakes >= PATIENCE;
      await ctx.db.patch(game._id, { mistakes: game.mistakes + 1, callMistakes });
      await say(ctx, game, { person: game.active, who: "person", text: (fedUp ? FED_UP : WRONG)[game.lang] });
      if (fedUp) await endCall(ctx, game);
      return false;
    }
    await ctx.db.patch(line._id, { caughtBy: [...line.caughtBy, args.evidence] });
    await ctx.db.patch(game._id, { found: [...game.found, caught], pendingSince: Date.now() });
    await ctx.scheduler.runAfter(0, internal.voice.reply, { game: game._id, callNumber: game.callNumber, confronted: caught });
    return true;
  },
});

export const hangUp = mutation({
  args: { game: v.id("games") },
  handler: async (ctx, args) => {
    const game = await ctx.db.get(args.game);
    if (game) await endCall(ctx, game);
  },
});

export const ring = internalMutation({
  args: { game: v.id("games") },
  handler: async (ctx, args) => {
    const game = await ctx.db.get(args.game);
    if (!game || game.status !== "live" || game.active || game.ringing) return;
    const next =
      broken("nives", game.found).length === 3 && !game.events.includes("tullio_call") ? "tullio"
      : game.found.length >= 2 && !game.events.includes("ada_call") ? "ada"
      : undefined;
    if (next) await ctx.db.patch(game._id, { ringing: next });
  },
});

export const accuse = mutation({
  args: { game: v.id("games"), person: suspect },
  handler: async (ctx, args) => {
    const game = await ctx.db.get(args.game);
    if (!game || game.status === "closed") throw new ConvexError("ended");
    await ctx.db.patch(game._id, {
      status: "closed", accused: args.person, active: undefined, ringing: undefined, pendingSince: undefined,
    });
  },
});

export const expire = internalMutation({
  args: { game: v.id("games") },
  handler: async (ctx, args) => {
    const game = await ctx.db.get(args.game);
    if (game?.status !== "live") return;
    await ctx.db.patch(game._id, { status: "accusing", active: undefined, ringing: undefined, pendingSince: undefined });
  },
});

export const claimVoice = internalMutation({
  args: { game: v.id("games") },
  handler: async (ctx, args) => {
    const game = await ctx.db.get(args.game);
    if (!game?.active || game.status !== "live" || game.voiceCall === game.callNumber) throw new ConvexError("ended");
    await ctx.db.patch(game._id, { voiceCall: game.callNumber });
  },
});

export const context = internalQuery({
  args: { game: v.id("games") },
  handler: async (ctx, args) => {
    const game = await ctx.db.get(args.game);
    if (!game) return null;
    const lines = await ctx.db.query("lines").withIndex("by_game", (q) => q.eq("game", args.game)).collect();
    const { active } = game;
    const gossip = active && active !== "ada"
      ? await ctx.db.query("gossip").withIndex("by_game_and_to", (q) => q.eq("game", args.game).eq("to", active)).collect()
      : [];
    return { ...game, lines, gossip };
  },
});

export const answer = internalMutation({
  args: { game: v.id("games"), callNumber: v.number(), text: v.string(), claims: v.array(claim), facts: v.array(v.string()) },
  handler: async (ctx, args) => {
    const game = await ctx.db.get(args.game);
    if (!game?.active || game.callNumber !== args.callNumber) return;
    await say(ctx, game, { person: game.active, who: "person", text: args.text, claims: args.claims });
    const docs = new Set<EvidenceId>([...game.docs, ...args.facts.flatMap((id) => FACTS[id]?.doc ?? [])]);
    await ctx.db.patch(game._id, { pendingSince: undefined, docs: [...docs] });
  },
});

export const spread = internalMutation({
  args: { game: v.id("games"), from: suspect, text: v.string(), topics: v.array(claim) },
  handler: async (ctx, args) => {
    const game = await ctx.db.get(args.game);
    if (game?.status !== "live") return;
    const to = GOSSIP_TO[args.from];
    if (game.active === to) return;
    await ctx.db.insert("gossip", { ...args, to });
    const text = {
      it: `${PEOPLE[args.from].name} ha telefonato a ${PEOPLE[to].name}.`,
      en: `${PEOPLE[args.from].name} phoned ${PEOPLE[to].name}.`,
    }[game.lang];
    await say(ctx, game, { person: to, who: "event", text });
    await ctx.db.patch(game._id, { events: game.events.filter((event) => event !== `heard_${to}`) });
  },
});

