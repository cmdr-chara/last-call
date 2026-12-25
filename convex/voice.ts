import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import { action, internalAction } from "./_generated/server";
import { ADMISSION, allowedClaims, CONFESSION_LINE, CONTRADICTS, FALLBACK, parseReply, systemPrompt } from "./nives";
import { evidence } from "./schema";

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

export const tokens = action({
  args: { call: v.id("calls") },
  handler: async (ctx, args): Promise<{ listen: string; speak: string }> => {
    const call = await ctx.runQuery(internal.calls.context, args);
    if (!call || call.status !== "live") throw new ConvexError("ended");
    const [listen, speak] = await Promise.all([mint("streaming"), mint("tts")]);
    return { listen, speak };
  },
});

export const reply = internalAction({
  args: { call: v.id("calls"), confronted: v.optional(evidence) },
  handler: async (ctx, args) => {
    const call = await ctx.runQuery(internal.calls.context, { call: args.call });
    if (!call) return;
    if (args.confronted && allowedClaims(call.found).length === 0) {
      await ctx.runMutation(internal.calls.answer, { call: args.call, text: CONFESSION_LINE[call.lang], claims: [] });
      return;
    }
    let result: ReturnType<typeof parseReply> = null;
    try {
      const messages = call.lines.map((line) =>
        line.who === "player"
          ? { role: "user", content: line.text }
          : { role: "assistant", content: JSON.stringify({ text: line.text, claims: line.claims }) },
      );
      if (messages[0]?.role === "assistant") messages.unshift({ role: "user", content: "(The phone rings.)" });
      if (args.confronted) messages.push({ role: "user", content: `(The investigator reads you the document that disproves "${CONTRADICTS[args.confronted]}".)` });
      const response = await fetch("https://llmgw.us.assemblyai.com/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: key(), "Content-Type": "application/json" },
        signal: AbortSignal.timeout(20_000),
        body: JSON.stringify({
          model: process.env.NIVES_MODEL ?? "gemma-4-31b",
          max_tokens: 500,
          messages: [{ role: "system", content: systemPrompt(call.lang, call.found, args.confronted) }, ...messages],
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "reply",
              strict: true,
              schema: {
                type: "object",
                properties: {
                  text: { type: "string" },
                  claims: { type: "array", items: { type: "string", enum: [...allowedClaims(call.found), "none"] } },
                },
                required: ["text", "claims"],
                additionalProperties: false,
              },
            },
          },
        }),
      });
      if (!response.ok) throw new Error(`llm ${response.status} ${await response.text()}`);
      result = parseReply((await response.json()).choices[0].message.content, call.found);
    } catch (error) {
      console.error(error);
    }
    const scripted = args.confronted ? ADMISSION[args.confronted][call.lang] : FALLBACK[call.lang];
    await ctx.runMutation(internal.calls.answer, { call: args.call, ...(result ?? { text: scripted, claims: [] }) });
  },
});
