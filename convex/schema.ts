import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const lang = v.union(v.literal("it"), v.literal("en"));
export const evidence = v.union(v.literal("phone"), v.literal("taxi"), v.literal("key"));
export const claim = v.union(v.literal("no_call"), v.literal("stayed_home"), v.literal("no_key"));

export default defineSchema({
  calls: defineTable({
    lang,
    endsAt: v.number(),
    status: v.union(v.literal("live"), v.literal("solved"), v.literal("ended")),
    found: v.array(evidence),
    mistakes: v.number(),
    questions: v.number(),
    pendingSince: v.optional(v.number()),
  }),
  lines: defineTable({
    call: v.id("calls"),
    who: v.union(v.literal("player"), v.literal("nives")),
    text: v.string(),
    claims: v.array(claim),
    caughtBy: v.optional(evidence),
  }).index("by_call", ["call"]),
});
