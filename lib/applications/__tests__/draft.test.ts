import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { draftValues, forgetDraft, readDraft, saveDraft } from "../draft";

const store = new Map<string, string>();
const DAY = 24 * 60 * 60 * 1000;

beforeEach(() => {
  store.clear();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("the parent's draft", () => {
  it("keeps typed answers only: no file, no photo, no document token, not the bots' box", () => {
    const form = new FormData();
    form.set("studentName", "Aisha Example");
    form.set("medicalInfo", "");
    form.set("doc.passport", "a-token");
    form.set("website", "http://spam.example");
    form.set("photo", new File(["x"], "aisha.png"));
    expect(draftValues(form)).toEqual({ studentName: "Aisha Example" });
  });

  it("comes back for seven days, then is removed", () => {
    saveDraft({ studentName: "Aisha Example" }, 0);
    expect(readDraft(7 * DAY - 1)).toEqual({ studentName: "Aisha Example" });
    expect(readDraft(7 * DAY)).toBeUndefined();
    expect(store.size).toBe(0);
  });

  it("is gone once forgotten, and a broken one counts as none", () => {
    saveDraft({ studentName: "Aisha Example" });
    forgetDraft();
    expect(readDraft()).toBeUndefined();
    store.set("raiz-admission-form", "{not json");
    expect(readDraft()).toBeUndefined();
  });

  it("a browser that refuses storage does not break the form", () => {
    const refuse = () => {
      throw new Error("denied");
    };
    vi.stubGlobal("localStorage", { getItem: refuse, setItem: refuse, removeItem: refuse });
    expect(() => saveDraft({ studentName: "Aisha Example" })).not.toThrow();
    expect(readDraft()).toBeUndefined();
  });
});
