export type Lang = "it" | "en";
export type EvidenceId = "phone" | "taxi" | "key";
export type Text = Record<Lang, string>;

export const CALL_MS = 6 * 60_000;
export const MAX_QUESTIONS = 40;
export const MAX_QUESTION_CHARS = 300;

export const EVIDENCE: { id: EvidenceId; title: Text; rows: [Text, Text][]; note: Text }[] = [
  {
    id: "phone",
    title: { it: "Tabulato telefonico", en: "Phone record" },
    rows: [
      [{ it: "Da", en: "From" }, { it: "Teatro Argo, portineria", en: "Teatro Argo, front desk" }],
      [{ it: "A", en: "To" }, { it: "N. Corsi, abitazione", en: "N. Corsi, home" }],
      [{ it: "Ore", en: "Time" }, { it: "22:31", en: "22:31" }],
      [{ it: "Durata", en: "Length" }, { it: "4 min 12 s", en: "4 min 12 s" }],
    ],
    note: { it: "Risposta alla seconda suoneria", en: "Answered on the second ring" },
  },
  {
    id: "taxi",
    title: { it: "Ricevuta del taxi", en: "Taxi receipt" },
    rows: [
      [{ it: "Partenza", en: "Pick-up" }, { it: "Via dei Tintori 8", en: "Via dei Tintori 8" }],
      [{ it: "Arrivo", en: "Drop-off" }, { it: "Teatro Argo", en: "Teatro Argo" }],
      [{ it: "Ore", en: "Time" }, { it: "22:48", en: "22:48" }],
      [{ it: "Totale", en: "Total" }, { it: "9,40 €", en: "€9.40" }],
    ],
    note: { it: "Cliente: Corsi", en: "Customer: Corsi" },
  },
  {
    id: "key",
    title: { it: "Registro delle chiavi", en: "Key register" },
    rows: [
      [{ it: "Chiave", en: "Key" }, { it: "Montacarichi", en: "Freight lift" }],
      [{ it: "Ritirata", en: "Taken" }, { it: "Lunedì, 17:05", en: "Monday, 17:05" }],
      [{ it: "Resa", en: "Returned" }, { it: "Mai", en: "Never" }],
      [{ it: "Firma", en: "Signed" }, { it: "Nives Corsi", en: "Nives Corsi" }],
    ],
    note: { it: "Unica copia", en: "Only copy" },
  },
];
