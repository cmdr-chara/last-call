import { expect, test } from "vitest";
import {
  CLAIM_IDS, endingFor, EVIDENCE_IDS, FACTS, LIES, openFacts, parseReply, standing, START_DOCS, systemPrompt,
  type Claim, type EvidenceId,
} from "./story";
import { SUSPECTS } from "../src/lib/case";

test("every lie can be reached and proved", () => {
  const found: Claim[] = [];
  const docs: EvidenceId[] = [...START_DOCS, "card"];
  for (let round = 0; round < CLAIM_IDS.length; round++) {
    for (const person of SUSPECTS) {
      docs.push(...openFacts(person, found, docs).map((id) => FACTS[id]!.doc));
      found.push(...standing(person, found, ["tullio_call"]).filter((id) => docs.includes(LIES[id].proof)));
    }
  }
  expect(new Set(docs)).toEqual(new Set(EVIDENCE_IDS));
  expect(new Set(found)).toEqual(new Set(CLAIM_IDS));
});

test("accusing Tullio needs both the clock and the nickname", () => {
  expect(endingFor("tullio", ["in_lodge", "just_bassi"])).toBe("solved");
  expect(endingFor("tullio", ["in_lodge"])).toBe("released");
  expect(endingFor("ferri", [...CLAIM_IDS])).toBe("wrong_ferri");
});

test("replies keep only claims and facts available right now", () => {
  const raw = JSON.stringify({ text: " Ero qui. ", claims: ["in_lodge", "no_call", "none"], facts: ["register", "sale"] });
  expect(parseReply(raw, ["in_lodge"], ["register"])).toEqual({ text: "Ero qui.", claims: ["in_lodge"], facts: ["register"] });
  expect(parseReply("Ero qui", [], [])).toBeNull();
});

test("a suspect's prompt never holds a secret the player has not uncovered", () => {
  const prompt = (person: "nives" | "tullio") => systemPrompt({ lang: "it", person, found: [], docs: [...START_DOCS], events: [], gossip: [], wary: [] });
  expect(prompt("tullio")).not.toMatch(/23:04|debts|medicine|saw Dottor Ferri/);
  expect(prompt("nives")).not.toMatch(/by taxi|dealer|Mimma/);
});
