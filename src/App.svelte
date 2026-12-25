<script lang="ts">
  import { ConvexClient } from "convex/browser";
  import type { FunctionReturnType } from "convex/server";
  import { ConvexError } from "convex/values";
  import { onDestroy, tick } from "svelte";
  import { api } from "../convex/_generated/api";
  import type { Id } from "../convex/_generated/dataModel";
  import { CALL_MS, EVIDENCE, MAX_QUESTION_CHARS, type EvidenceId, type Lang } from "./lib/case";
  import { Listener, Speaker } from "./lib/phone";
  import { COPY } from "./lib/text";
  import Phone from "./Phone.svelte";
  import Wave from "./Wave.svelte";

  const convex = new ConvexClient(import.meta.env.DEV ? location.origin : import.meta.env.VITE_CONVEX_URL);

  let lang = $state<Lang>(navigator.language.startsWith("it") ? "it" : "en");
  let callId = $state<Id<"calls">>();
  let call = $state<FunctionReturnType<typeof api.calls.get>>(null);
  let dialing = $state(false);
  let speaking = $state(false);
  let muted = $state(false);
  let hasMic = $state(false);
  let partial = $state("");
  let draft = $state("");
  let picked = $state<Id<"lines">>();
  let notice = $state("");
  let now = $state(Date.now());
  let speaker = $state.raw<Speaker>();
  let listener = $state.raw<Listener>();
  let unsubscribe: (() => void) | undefined;
  let log = $state<HTMLElement>();
  let spoken = 0;
  let queue = Promise.resolve();

  const t = $derived(COPY[lang]);
  const live = $derived(call?.status === "live");
  const left = $derived(call ? Math.max(0, Math.min(CALL_MS, call.endsAt - now)) : CALL_MS);
  const clock = $derived(`${Math.floor(left / 60_000)}:${String(Math.floor(left / 1000) % 60).padStart(2, "0")}`);
  const status = $derived(
    speaking ? t.speaking : call?.thinking ? t.thinking : !hasMic ? t.typing : muted ? t.muted : t.listening,
  );

  const timer = setInterval(() => (now = Date.now()), 250);
  onDestroy(() => {
    clearInterval(timer);
    unsubscribe?.();
    disconnect();
    void convex.close();
  });

  $effect(() => {
    document.documentElement.lang = lang;
    document.title = t.title;
  });
  $effect(() => {
    if (listener) listener.open = !!live && !muted && !speaking && !call?.thinking;
  });
  $effect(() => {
    void [call?.lines.length, partial, call?.thinking];
    void tick().then(() => log?.scrollTo({ top: log.scrollHeight }));
  });

  function disconnect() {
    listener?.close();
    listener = undefined;
    speaker?.close();
    speaker = undefined;
    speaking = false;
    hasMic = false;
    partial = "";
  }

  function voiceNewLines() {
    const lines = call?.lines ?? [];
    for (const line of lines.slice(spoken)) {
      if (line.who !== "nives") continue;
      const voice = speaker;
      if (!voice) continue;
      speaking = true;
      queue = queue
        .then(() => (voice === speaker ? voice.say(line.text) : undefined))
        .catch(() => {
          if (voice === speaker) notice = t.noVoice;
        });
    }
    spoken = lines.length;
    const current = queue;
    void current.then(() => {
      if (current !== queue) return;
      speaking = false;
      if (call && call.status !== "live") disconnect();
    });
  }

  async function dial() {
    dialing = true;
    notice = "";
    picked = undefined;
    muted = false;
    spoken = 0;
    unsubscribe?.();
    disconnect();
    try {
      const id = await convex.mutation(api.calls.start, { lang });
      callId = id;
      try {
        const { listen, speak } = await convex.action(api.voice.tokens, { call: id });
        speaker = new Speaker(speak, lang);
        const mic = new Listener();
        listener = mic;
        void mic
          .start(listen, lang, {
            partial: (text) => (partial = text),
            final: (text) => {
              partial = "";
              void ask(text);
            },
            lost: () => {
              hasMic = false;
              notice = t.noMic;
            },
          })
          .then(() => (hasMic = listener === mic))
          .catch(() => {
            if (listener === mic) notice = t.noMic;
          });
      } catch {
        notice = t.noVoice;
      }
      unsubscribe = convex.onUpdate(api.calls.get, { call: id }, (value) => {
        call = value;
        voiceNewLines();
      });
    } catch (error) {
      notice = error instanceof ConvexError && error.data === "busy" ? t.busy : t.failed;
    }
    dialing = false;
  }

  async function ask(text: string) {
    if (!callId || !text.trim()) return false;
    try {
      await convex.mutation(api.calls.ask, { call: callId, text });
      notice = "";
      return true;
    } catch {
      return false;
    }
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    const text = draft;
    if (await ask(text)) draft = "";
  }

  async function confront(evidence: EvidenceId) {
    if (!picked) {
      notice = t.pick;
      return;
    }
    const line = picked;
    picked = undefined;
    try {
      notice = (await convex.mutation(api.calls.confront, { line, evidence })) ? t.right : t.wrong;
    } catch {
      picked = line;
    }
  }

  async function hangUp() {
    if (callId) await convex.mutation(api.calls.hangUp, { call: callId });
    disconnect();
  }
</script>

{#if !call}
  <main class="intro">
    <button class="quiet language" onclick={() => (lang = lang === "it" ? "en" : "it")}>{t.language}</button>
    <h1>{t.title}</h1>
    <div class="case">
      <p>{t.brief}</p>
      <p class="goal">{t.goal}</p>
      <button class="primary" onclick={dial} disabled={dialing}>{dialing ? t.calling : t.call}</button>
      <p class="notice" role="status">{notice}</p>
    </div>
    <Phone lifted={dialing} label={t.phone} />
  </main>
{:else}
  <main class="desk">
    <header>
      <div>
        <h1>Nives Corsi</h1>
        <p role="status">{live ? status : call.status === "solved" ? t.solved : t.ended}</p>
      </div>
      <Wave {speaker} active={speaking} />
      {#if live}
        <time class={{ late: left < 60_000 }}>{clock}</time>
        {#if hasMic}
          <button class="quiet" aria-pressed={muted} onclick={() => (muted = !muted)}>{muted ? t.unmute : t.mute}</button>
        {/if}
        <button class="primary" onclick={hangUp}>{t.hangUp}</button>
      {:else}
        <button class="primary" onclick={dial} disabled={dialing}>{t.again}</button>
      {/if}
    </header>

    <section class="notebook" aria-label={t.notes}>
      <ol bind:this={log}>
        {#each call.lines as line (line.id)}
          <li class={line.who}>
            {#if line.who === "nives"}
              <button
                aria-pressed={picked === line.id}
                class={{ caught: line.caughtBy }}
                disabled={!live || !!line.caughtBy}
                onclick={() => (picked = picked === line.id ? undefined : line.id)}
              >{line.text}</button>
              {#if line.caughtBy}<small>{EVIDENCE.find((e) => e.id === line.caughtBy)?.title[lang]}</small>{/if}
            {:else}
              <p><span class="sr">{t.you}: </span>{line.text}</p>
            {/if}
          </li>
        {/each}
        {#if partial}<li class="player partial"><p>{partial}</p></li>{/if}
      </ol>
      {#if live}
        <form onsubmit={submit}>
          <input bind:value={draft} maxlength={MAX_QUESTION_CHARS} aria-label={t.write} placeholder={t.write} autocomplete="off" />
          <button class="quiet" disabled={!draft.trim() || call.thinking}>{t.send}</button>
        </form>
      {:else}
        <div class="result">
          {#if call.status === "solved"}<strong>{t.solvedNote}</strong>{/if}
          <span>{t.lies}: {call.found.length} / 3</span>
          <span>{t.mistakes}: {call.mistakes}</span>
        </div>
      {/if}
    </section>

    <section class="documents" aria-label={t.documents}>
      <p class="hint" role="status">{!live ? "" : picked ? t.pickDocument : notice || t.pick}</p>
      <div>
        {#each EVIDENCE as item (item.id)}
          {const used = $derived(call.found.includes(item.id))}
          <button class={["paper", item.id, { ready: picked && !used }]} disabled={!live || used || call.thinking} onclick={() => confront(item.id)}>
            <strong>{item.title[lang]}</strong>
            {#each item.rows as [label, value]}
              <span class="row"><span>{label[lang]}</span><span>{value[lang]}</span></span>
            {/each}
            <em>{item.note[lang]}</em>
          </button>
        {/each}
      </div>
    </section>
  </main>
{/if}
