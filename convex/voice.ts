import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import { action, internalAction } from "./_generated/server";
import { claim, suspect } from "./schema";
import {
  broken, CLAIM_IDS, FALLBACK, GOSSIP_TO, gossipPrompt, LIES, NIVES_BREAKS, openFacts, parseReply, standing, systemPrompt, type Claim,
} from "./story";

const key = () => {
  const value = process.env.ASSEMBLYAI_API_KEY;
  if (!value) throw new ConvexError("missing_key");
  return value;
};

async function mint(product: "streaming" | "tts") {
  const others = ["streaming", "tts", "speech_to_speech", "llm_gateway", "sync", "dictation"].filter((p) => p !== product);
  const response = await fetch("https://token.us.assemblyai.com/v1/token", {
    method: "POST",
    headers: { Authorization: key(), "Content-Type": "application/json" },
    body: JSON.stringify({
      product,
      expires_in_seconds: product === "tts" ? 600 : 60,
      max_session_duration_seconds: 420,
      access: Object.fromEntries(others.map((p) => [p, { enabled: false }])),
    }),
  });
  if (!response.ok) {
    console.error("token", product, response.status, await response.text());
    throw new ConvexError("voice_unavailable");
  }
  return (await response.json()).token as string;
}

type Message = { role: string; content: string };

async function complete(messages: Message[], properties: Record<string, object>, retries = [1500, 4000]): Promise<string> {
  const response = await fetch("https://llmgw.us.assemblyai.com/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: key(), "Content-Type": "application/json" },
    signal: AbortSignal.timeout(20_000),
    body: JSON.stringify({
      model: process.env.LLM_MODEL ?? "gemma-4-31b",
      max_tokens: 500,
      messages,
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "reply",
          strict: true,
          schema: { type: "object", properties, required: Object.keys(properties), additionalProperties: false },
        },
      },
    }),
  });
  if (response.status === 429 && retries.length) {
    await new Promise((resolve) => setTimeout(resolve, retries[0]));
    return complete(messages, properties, retries.slice(1));
  }
  if (!response.ok) throw new Error(`llm ${response.status} ${await response.text()}`);
  return (await response.json()).choices[0].message.content;
}

const listOf = (ids: string[]) => ({ type: "array", items: { type: "string", enum: [...ids, "none"] } });

export const tokens = action({
  args: { game: v.id("games") },
  handler: async (ctx, args): Promise<{ listen: string; speak: string }> => {
    const game = await ctx.runQuery(internal.calls.context, args);
    if (!game?.active) throw new ConvexError("ended");
    const [listen, speak] = await Promise.all([mint("streaming"), mint("tts")]);
    return { listen, speak };
  },
});

export const reply = internalAction({
  args: { game: v.id("games"), callNumber: v.number(), confronted: v.optional(claim) },
  handler: async (ctx, args) => {
    const game = await ctx.runQuery(internal.calls.context, { game: args.game });
    const person = game?.active;
    if (!game || !person || game.callNumber !== args.callNumber) return;
    const { confronted } = args;
    const target = { game: args.game, callNumber: args.callNumber };
    if (confronted && person === "nives" && broken("nives", game.found).length === 3) {
      const text = `${LIES[confronted].admit[game.lang]} ${NIVES_BREAKS[game.lang]}`;
      await ctx.runMutation(internal.calls.answer, { ...target, text, claims: [], facts: [] });
      return;
    }
    const claims = standing(person, game.found, game.events);
    const facts = openFacts(person, game.found, game.docs);
    let result: ReturnType<typeof parseReply> = null;
    try {
      const messages: Message[] = game.lines
        .filter((line) => line.person === person && line.who !== "event")
        .slice(-24)
        .map((line) =>
          line.who === "player"
            ? { role: "user", content: line.text }
            : { role: "assistant", content: JSON.stringify({ text: line.text, claims: line.claims, facts: [] }) },
        );
      if (messages[0]?.role === "assistant") messages.unshift({ role: "user", content: "(The phone rings.)" });
      if (confronted) messages.push({ role: "user", content: "(The investigator reads you the document that disproves what you said.)" });
      const system = systemPrompt({
        lang: game.lang, person, found: game.found, docs: game.docs, events: game.events, gossip: game.gossip, confronted,
        wary: game.gossip.flatMap((item) => item.topics),
      });
      const raw = await complete([{ role: "system", content: system }, ...messages], {
        text: { type: "string" }, claims: listOf(claims), facts: listOf(facts),
      });
      result = parseReply(raw, claims, facts);
    } catch (error) {
      console.error(error);
    }
    const scripted = confronted ? LIES[confronted].admit : FALLBACK;
    await ctx.runMutation(internal.calls.answer, { ...target, ...(result ?? { text: scripted[game.lang], claims: [], facts: [] }) });
  },
});

export const gossip = internalAction({
  args: { game: v.id("games"), from: suspect, callNumber: v.number() },
  handler: async (ctx, args) => {
    const game = await ctx.runQuery(internal.calls.context, { game: args.game });
    if (!game) return;
    const lines = game.lines.filter((line) => line.callNumber === args.callNumber && line.who !== "event");
    if (!lines.some((line) => line.who === "player")) return;
    const to = GOSSIP_TO[args.from];
    const topics = CLAIM_IDS.filter((id) => LIES[id].by === to && !LIES[id].after && !game.found.includes(id));
    const transcript = lines.map((line) => `${line.who === "player" ? "Investigator" : args.from}: ${line.text}`).join("\n");
    try {
      const raw = JSON.parse(
        await complete([{ role: "user", content: gossipPrompt(args.from, to, transcript, topics) }], {
          text: { type: "string" }, topics: listOf(topics),
        }),
      );
      if (typeof raw.text !== "string" || !raw.text.trim()) return;
      const warned: Claim[] = topics.filter((id) => Array.isArray(raw.topics) && raw.topics.includes(id));
      await ctx.runMutation(internal.calls.spread, { game: args.game, from: args.from, text: raw.text.trim().slice(0, 500), topics: warned });
    } catch (error) {
      console.error(error);
    }
  },
});
