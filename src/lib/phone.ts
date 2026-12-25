import type { Lang } from "./case";

const SPEECH_RATE = 24_000;
const MIC_RATE = 16_000;

export class Speaker {
  #context = new AudioContext({ sampleRate: SPEECH_RATE });
  #input: AudioNode;
  #analyser: AnalyserNode;
  #samples: Uint8Array<ArrayBuffer>;
  #next = 0;
  #abort = new AbortController();
  #token: string;
  #lang: Lang;

  constructor(token: string, lang: Lang) {
    this.#token = token;
    this.#lang = lang;
    const low = new BiquadFilterNode(this.#context, { type: "highpass", frequency: 280 });
    const high = new BiquadFilterNode(this.#context, { type: "lowpass", frequency: 3600 });
    this.#analyser = new AnalyserNode(this.#context, { fftSize: 256 });
    this.#samples = new Uint8Array(this.#analyser.fftSize);
    low.connect(high).connect(this.#analyser).connect(this.#context.destination);
    this.#input = low;
  }

  level() {
    this.#analyser.getByteTimeDomainData(this.#samples);
    return Math.max(...this.#samples.map((value) => Math.abs(value - 128))) / 128;
  }

  async say(text: string) {
    await this.#context.resume();
    const response = await fetch("https://tts.us.assemblyai.com/v1/speech", {
      method: "POST",
      headers: { Authorization: this.#token, "Content-Type": "application/json" },
      signal: this.#abort.signal,
      body: JSON.stringify({
        text,
        voice_id: this.#lang === "it" ? "aai-giada" : "aai-charlotte",
        language: this.#lang === "it" ? "italian" : "english",
        encoding: "pcm_s16le",
        sample_rate: SPEECH_RATE,
      }),
    });
    if (!response.ok || !response.body) throw new Error(`speech ${response.status}`);
    const reader = response.body.getReader();
    let rest = new Uint8Array();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const bytes = new Uint8Array(rest.length + value.length);
      bytes.set(rest);
      bytes.set(value, rest.length);
      const even = bytes.length & ~1;
      rest = bytes.slice(even);
      if (even) this.#play(new Int16Array(bytes.buffer, 0, even / 2));
    }
    const left = this.#next - this.#context.currentTime;
    if (left > 0) await new Promise((resolve) => setTimeout(resolve, left * 1000));
  }

  #play(samples: Int16Array) {
    if (this.#context.state === "closed") return;
    const buffer = this.#context.createBuffer(1, samples.length, SPEECH_RATE);
    buffer.copyToChannel(Float32Array.from(samples, (sample) => sample / 32768), 0);
    const source = new AudioBufferSourceNode(this.#context, { buffer });
    source.connect(this.#input);
    this.#next = Math.max(this.#next, this.#context.currentTime + 0.06);
    source.start(this.#next);
    this.#next += buffer.duration;
  }

  close() {
    this.#abort.abort();
    void this.#context.close();
  }
}

export class Listener {
  open = false;
  #socket?: WebSocket;
  #stream?: MediaStream;
  #context?: AudioContext;
  #closed = false;

  async start(token: string, lang: Lang, on: { partial(text: string): void; final(text: string): void; lost(): void }) {
    this.#stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 },
    });
    if (this.#closed) return this.close();
    this.#context = new AudioContext({ sampleRate: MIC_RATE });
    await this.#context.audioWorklet.addModule("/mic-worklet.js");
    if (this.#closed) return this.close();
    const query = new URLSearchParams({
      token,
      sample_rate: String(MIC_RATE),
      speech_model: "assemblyai-stt-3-7-realtime-agent",
      language_codes: JSON.stringify([lang]),
    });
    const socket = new WebSocket(`wss://streaming.us.assemblyai.com/v3/ws?${query}`);
    this.#socket = socket;
    socket.onmessage = ({ data }) => {
      const message = JSON.parse(data);
      if (message.type !== "Turn" || !this.open) return;
      if (message.end_of_turn) {
        if (message.transcript.trim()) on.final(message.transcript);
      } else on.partial(message.transcript);
    };
    socket.onclose = () => {
      if (!this.#closed) on.lost();
    };
    const mic = new AudioWorkletNode(this.#context, "mic", { numberOfOutputs: 0 });
    const silence = new Int16Array(800);
    mic.port.onmessage = ({ data }) => {
      if (socket.readyState === WebSocket.OPEN) socket.send(this.open ? data : silence);
    };
    this.#context.createMediaStreamSource(this.#stream).connect(mic);
  }

  close() {
    this.#closed = true;
    this.open = false;
    this.#stream?.getTracks().forEach((track) => track.stop());
    if (this.#context && this.#context.state !== "closed") void this.#context.close();
    if (this.#socket?.readyState === WebSocket.OPEN) this.#socket.send('{"type":"Terminate"}');
    else this.#socket?.close();
  }
}
