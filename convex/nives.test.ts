import { expect, test } from "vitest";
import { parseReply, systemPrompt } from "./nives";

test("a reply can only assert lies that are still standing", () => {
  const raw = JSON.stringify({ text: " Ero a casa. ", claims: ["stayed_home", "no_call", "none", "x"] });
  expect(parseReply(raw, ["phone"])).toEqual({ text: "Ero a casa.", claims: ["stayed_home"] });
});

test("malformed replies are rejected", () => {
  expect(parseReply("Ero a casa", [])).toBeNull();
  expect(parseReply('{"text":"","claims":[]}', [])).toBeNull();
});

test("the model never sees a truth the player has not uncovered", () => {
  expect(systemPrompt("it", [])).not.toMatch(/dottore|by taxi|frightened/);
  expect(systemPrompt("it", ["phone"])).not.toMatch(/dottore|by taxi/);
  expect(systemPrompt("it", ["phone", "taxi", "key"])).toMatch(/dottore/);
});
