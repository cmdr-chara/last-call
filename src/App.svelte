<script lang="ts">
  import { ConvexClient } from "convex/browser";
  import type { FunctionReturnType } from "convex/server";
  import { ConvexError } from "convex/values";
  import { onDestroy, tick } from "svelte";
  import { api } from "../convex/_generated/api";
  import type { Id } from "../convex/_generated/dataModel";
  import { GAME_MS, MAX_QUESTION_CHARS, PEOPLE, SUSPECTS, type Lang, type Person, type Suspect } from "./lib/case";
  import { Listener, ringBell, Speaker } from "./lib/phone";
  import { COPY } from "./lib/text";
  import Phone from "./Phone.svelte";
  import Wave from "./Wave.svelte";

  type Game = NonNullable<FunctionReturnType<typeof api.calls.get>>;
  type DocId = Game["docs"][number]["id"];

  const convex = new ConvexClient(import.meta.env.DEV ? location.origin : import.meta.env.VITE_CONVEX_URL);

  let lang = $state<Lang>(localStorage.getItem("lang") === "it" ? "it" : "en");
  let gameId = $state<Id<"games">>();
  let game = $state.raw<Game | null>(null);
  let selected = $state<Person>("nives");
  let busy = $state(false);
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
  let log = $state<HTMLElement>();
  let papers = $state<HTMLElement>();
  let dialog = $state<HTMLDialogElement>();
  let unsubscribe: (() => void) | undefined;
  let connected = 0;
  let queue = Promise.resolve();
  const spoken = new Set<string>();

  const t = $derived(COPY[lang]);
  const active = $derived(game?.active);
  const ringing = $derived(game?.ringing);
  const onCall = $derived(!!active && selected === active);
  const people = $derived<Person[]>(
    ringing === "ada" || game?.lines.some((line) => line.person === "ada") ? [...SUSPECTS, "ada"] : SUSPECTS,
  );
  const thread = $derived(game?.lines.filter((line) => line.person === selected) ?? []);
  const left = $derived(game ? Math.max(0, Math.min(GAME_MS, game.endsAt - now)) : GAME_MS);
  const clock = $derived(`${Math.floor(left / 60_000)}:${String(Math.floor(left / 1000) % 60).padStart(2, "0")}`);
  const status = $derived(
    !active ? t.idle : speaking ? t.speaking : game?.thinking ? t.thinking : !hasMic ? t.typing : muted ? t.muted : t.listening,
  );

  let guided = $state(localStorage.getItem("guide") !== "done");
  const step = $derived.by(() => {
    if (!guided || !game || game.status !== "live") return;
    if (game.found > 0) return "free";
    if (!active) return "call";
    if (game.guide) return picked === game.guide.line ? "doc" : "line";
    if (active === "nives") return "ask";
  });
  const guideText = $derived.by(() => {
    if (!step) return "";
    if (step !== "doc") return t.guide[step];
    return t.guide.doc(game?.docs.find((doc) => doc.id === game?.guide?.doc)?.title ?? "");
  });

  function switchLanguage() {
    lang = lang === "it" ? "en" : "it";
    localStorage.setItem("lang", lang);
  }

  function endGuide() {
    guided = false;
    localStorage.setItem("guide", "done");
  }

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
    if (listener) listener.open = !!active && !muted && !speaking && !game?.thinking;
  });
  $effect(() => {
    if (ringing) return ringBell();
  });
  $effect(() => {
    void [thread.length, partial, game?.thinking];
    void tick().then(() => log?.scrollTo({ top: log.scrollHeight }));
  });
  $effect(() => {
    if (game?.status === "accusing" && dialog && !dialog.open) dialog.showModal();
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

  async function openLine(id: Id<"games">, person: Person, call: number) {
    try {
      const { listen, speak } = await convex.action(api.voice.tokens, { game: id });
      if (connected !== call) return;
      speaker = new Speaker(speak, lang, person);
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
        .then(() => {
          if (listener === mic) hasMic = true;
        })
        .catch(() => {
          if (listener === mic) notice = t.noMic;
        });
    } catch {
      if (connected === call) notice = t.noVoice;
    }
  }

  function update(value: Game, id: Id<"games">) {
    const known = game?.docs.length ?? value.docs.length;
    game = value;
    if (value.docs.length > known) {
      notice = t.newDocument(value.docs.at(-1)!.title);
      void tick().then(() => papers?.scrollTo({ top: 0, left: 0, behavior: "smooth" }));
    }
    if (!value.active) {
      connected = 0;
      picked = undefined;
      disconnect();
      return;
    }
    const call = value.callNumber;
    if (connected !== call) {
      disconnect();
      connected = call;
      selected = value.active;
      muted = false;
      queue = openLine(id, value.active, call);
    }
    for (const line of value.lines) {
      if (line.callNumber !== call || line.who !== "person" || spoken.has(line.id)) continue;
      spoken.add(line.id);
      queue = queue.then(async () => {
        const voice = speaker;
        if (!voice || connected !== call) return;
        speaking = true;
        try {
          await voice.say(line.text);
        } catch {
          if (voice === speaker) notice = t.noVoice;
        }
        if (voice === speaker) speaking = false;
      });
    }
  }

  async function attempt<T>(action: () => Promise<T>) {
    busy = true;
    notice = "";
    try {
      return await action();
    } catch (error) {
      notice = error instanceof ConvexError && error.data === "busy" ? t.busy : t.failed;
    } finally {
      busy = false;
    }
  }

  const begin = () =>
    attempt(async () => {
      unsubscribe?.();
      disconnect();
      connected = 0;
      const id = await convex.mutation(api.calls.start, { lang });
      gameId = id;
      game = null;
      selected = "nives";
      unsubscribe = convex.onUpdate(api.calls.get, { game: id }, (value) => value && update(value, id));
    });
  const dial = (person: Suspect) => attempt(() => convex.mutation(api.calls.dial, { game: gameId!, person }));
  const pickUp = () => attempt(() => convex.mutation(api.calls.pickUp, { game: gameId! }));
  const hangUp = () => attempt(() => convex.mutation(api.calls.hangUp, { game: gameId! }));
  const accuse = (person: Suspect) =>
    attempt(() => convex.mutation(api.calls.accuse, { game: gameId!, person }));

  async function ask(text: string) {
    if (!gameId || !text.trim()) return false;
    try {
      await convex.mutation(api.calls.ask, { game: gameId, text });
      notice = "";
      return true;
    } catch {
      return false;
    }
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (await ask(draft)) draft = "";
  }

  async function confront(evidence: DocId) {
    if (!picked) {
      notice = t.pick;
      return;
    }
    const line = picked;
    const { name } = PEOPLE[selected];
    picked = undefined;
    try {
      const right = await convex.mutation(api.calls.confront, { line, evidence });
      notice = right ? t.right : game?.active ? t.wrong : t.fedUp(name);
    } catch {
      picked = line;
    }
  }
</script>

{#if !game}
  <main class="intro">
    <button class="quiet language" onclick={switchLanguage}>{t.language}</button>
    <h1>{t.title}</h1>
    <div class="case">
      <p>{t.brief}</p>
      <p class="goal">{t.goal}</p>
      <button class="primary" onclick={begin} disabled={busy}>{busy ? t.starting : t.begin}</button>
      <p class="privacy">{t.privacy}</p>
      <p class="notice" role="status">{notice}</p>
    </div>
    <Phone lifted={busy} label={t.phone} />
  </main>
{:else if game.ending}
  <main class="intro">
    <h1 class="verdict">{t.endings[game.ending].title}</h1>
    <div class="case">
      <p>{t.endings[game.ending].text}</p>
      <p class="goal">{t.lies}: {game.found} / {game.lies}<br />{t.mistakes}: {game.mistakes}</p>
      <button class="primary" onclick={begin} disabled={busy}>{busy ? t.starting : t.again}</button>
      <p class="notice" role="status">{notice}</p>
    </div>
    <Phone lifted={false} label={t.phone} />
  </main>
{:else}
  <main class="desk">
    <header>
      <div>
        <h1>{active ? PEOPLE[active].name : t.title}</h1>
        <p role="status">{status}</p>
      </div>
      <Wave {speaker} active={speaking} />
      <time class={{ late: left < 60_000 }}>{clock}</time>
      {#if active && hasMic}
        <button class="quiet" aria-pressed={muted} onclick={() => (muted = !muted)}>{muted ? t.unmute : t.mute}</button>
      {/if}
      {#if active}
        <button class="primary" onclick={hangUp}>{t.hangUp}</button>
      {:else}
        <button class="quiet" onclick={() => dialog?.showModal()}>{t.accuse}</button>
      {/if}
    </header>

    {#if step}
      <aside class="guide">
        <p role="status">{guideText}</p>
        <button onclick={endGuide}>{step === "free" ? t.guide.done : t.guide.skip}</button>
      </aside>
    {/if}

    <section class="notebook">
      <nav aria-label={t.people}>
        {#each people as person (person)}
          <button aria-current={selected === person} onclick={() => ((selected = person), (picked = undefined))}>
            <strong>{PEOPLE[person].name}</strong>
            <span class={{ hot: person === active || person === ringing }}>
              {person === active ? t.online : person === ringing ? t.incoming : PEOPLE[person].role[lang]}
            </span>
          </button>
        {/each}
      </nav>
      <ol bind:this={log}>
        {#each thread as line (line.id)}
          <li class={line.who}>
            {#if line.who === "person"}
              <button
                aria-pressed={picked === line.id}
                class={{ caught: line.caughtBy.length, cue: step === "line" && line.id === game.guide?.line }}
                disabled={!onCall}
                onclick={() => (picked = picked === line.id ? undefined : line.id)}
              >{line.text}</button>
              {#each line.caughtBy as id}<small>{game.docs.find((doc) => doc.id === id)?.title}</small>{/each}
            {:else}
              <p>{#if line.who === "player"}<span class="sr">{t.you}: </span>{/if}{line.text}</p>
            {/if}
          </li>
        {:else}
          <li class="event"><p>{t.neverCalled(PEOPLE[selected].name)}</p></li>
        {/each}
        {#if partial && onCall}<li class="player partial"><p>{partial}</p></li>{/if}
      </ol>
      <footer>
        {#if ringing}
          <p class="hot" role="alert">{t.ringing(PEOPLE[ringing].name)}</p>
          <button class="primary" onclick={pickUp} disabled={busy}>{t.pickUp}</button>
        {:else if onCall}
          <form class={{ cue: step === "ask" && !game.thinking }} onsubmit={submit}>
            <input bind:value={draft} maxlength={MAX_QUESTION_CHARS} aria-label={t.write} placeholder={t.write} autocomplete="off" />
            <button class="quiet" disabled={!draft.trim() || game.thinking}>{t.send}</button>
          </form>
        {:else if active}
          <p>{t.onPhoneWith(PEOPLE[active].name)}</p>
          <button class="quiet" onclick={() => (selected = active)}>{t.back}</button>
        {:else if selected === "ada"}
          <p>{t.noCallback}</p>
        {:else}
          {const suspect = $derived(selected)}
          <button class={["primary wide", { cue: step === "call" && suspect === "nives" }]} onclick={() => dial(suspect)} disabled={busy}>
            {busy ? t.calling : t.call(PEOPLE[suspect].name)}
          </button>
        {/if}
      </footer>
    </section>

    <section class="documents" aria-label={t.documents}>
      <p class="hint" role="status">{step && step !== "free" ? notice : picked ? t.pickDocument : notice || t.pick}</p>
      <div bind:this={papers}>
        {#each game.docs.toReversed() as doc (doc.id)}
          <button class={["paper", `doc-${doc.id}`, { ready: step === "doc" ? doc.id === game.guide?.doc : picked }]} disabled={!active || game.thinking} onclick={() => confront(doc.id)}>
            <strong>{doc.title}</strong>
            {#each doc.rows as [label, value]}
              <span class="row"><span>{label}</span><span>{value}</span></span>
            {/each}
            <em>{doc.note}</em>
          </button>
        {/each}
      </div>
    </section>
  </main>

  <dialog bind:this={dialog} onclose={() => game?.status === "accusing" && dialog?.showModal()} aria-labelledby="accuse-title">
    <h2 id="accuse-title">{t.accuseTitle}</h2>
    <p>{game.status === "accusing" ? t.timeUp : t.accuseNote}</p>
    {#each SUSPECTS as person}
      <button class="primary" onclick={() => accuse(person)} disabled={busy}>{t.accusePerson(PEOPLE[person].name)}</button>
    {/each}
    {#if game.status === "live"}<button class="quiet" onclick={() => dialog?.close()}>{t.cancel}</button>{/if}
  </dialog>
{/if}
