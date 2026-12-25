export type Lang = "it" | "en";
export type Text = Record<Lang, string>;
export type Suspect = "nives" | "tullio" | "ferri";
export type Person = Suspect | "ada";

export const SUSPECTS: Suspect[] = ["nives", "tullio", "ferri"];
export const GAME_MS = 15 * 60_000;
export const MAX_QUESTION_CHARS = 300;

export const PEOPLE: Record<Person, { name: string; role: Text }> = {
  nives: { name: "Nives Corsi", role: { it: "Sarta del teatro", en: "Costume maker" } },
  tullio: { name: "Tullio Bassi", role: { it: "Guardiano notturno", en: "Night watchman" } },
  ferri: { name: "Aldo Ferri", role: { it: "Direttore del teatro", en: "Theatre director" } },
  ada: { name: "Ada Vani", role: { it: "Sorella di Ettore", en: "Ettore's sister" } },
};
