# Last Call

A detective game played over the phone. Ettore Vani, caretaker of the Teatro Argo, is dead. You have fifteen minutes to question three suspects with your own voice, match their lies to the documents and accuse one of them.

![A call with Nives Corsi, with a statement selected and two documents on the desk](docs/call.png)

Play it at https://cmdr-chara.github.io/last-call/, in English or Italian. Questions can also be typed.

## How it works

- The culprit, the lies and the evidence are written by hand in `convex/story.ts`. The language model only words the replies and reports which lie or fact it used. The server drops anything that isn't available at that point in the game.
- When you hang up, a suspect may phone a colleague and repeat what you said.
- [Convex](https://convex.dev) stores the game, runs the suspects' actions and schedules incoming calls. The interface updates from a live query.
- [AssemblyAI](https://www.assemblyai.com) transcribes the player, generates the replies through its LLM Gateway and speaks them. The browser only receives short-lived tokens.
- The interface is Svelte.

## Run it locally

You need Node 22 or later and an AssemblyAI API key.

```sh
npm install
npm run backend
```

Leave that running. In a second terminal:

```sh
npx convex env set ASSEMBLYAI_API_KEY
npm run dev
```

Open http://127.0.0.1:5199. The microphone needs `localhost`, `127.0.0.1` or HTTPS.

The default model is `gemma-4-31b`. To use another one your account can access, set `LLM_MODEL` with `npx convex env set`.

## Checks

```sh
npm run check
npm test
npm run build
```
