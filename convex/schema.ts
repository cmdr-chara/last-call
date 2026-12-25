import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { CLAIM_IDS, EVIDENCE_IDS } from "./story";

const oneOf = <T extends string>(ids: readonly T[]) => v.union(...ids.map((id) => v.literal(id)));

export const lang = v.union(v.literal("it"), v.literal("en"));
export const evidence = oneOf(EVIDENCE_IDS);
export const claim = oneOf(CLAIM_IDS);
export const suspect = v.union(v.literal("nives"), v.literal("tullio"), v.literal("ferri"));
export const person = v.union(suspect, v.literal("ada"));

export default defineSchema({
  games: defineTable({
    lang,
    endsAt: v.number(),
    status: v.union(v.literal("live"), v.literal("accusing"), v.literal("closed")),
    found: v.array(claim),
    docs: v.array(evidence),
    events: v.array(v.string()),
    active: v.optional(person),
    callNumber: v.number(),
    voiceCall: v.optional(v.number()),
    ringing: v.optional(person),
    mistakes: v.number(),
    callMistakes: v.optional(v.number()),
    questions: v.number(),
    pendingSince: v.optional(v.number()),
    accused: v.optional(suspect),
  }),
  lines: defineTable({
    game: v.id("games"),
    person,
    who: v.union(v.literal("player"), v.literal("person"), v.literal("event")),
    text: v.string(),
    claims: v.array(claim),
    caughtBy: v.array(evidence),
    callNumber: v.number(),
  }).index("by_game", ["game"]),
  gossip: defineTable({
    game: v.id("games"),
    from: suspect,
    to: suspect,
    text: v.string(),
    topics: v.array(claim),
  }).index("by_game_and_to", ["game", "to"]),
});
