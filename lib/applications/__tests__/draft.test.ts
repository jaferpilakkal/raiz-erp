import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { draftValues, forgetDraft, forgetSentDraft, readDraft, saveDraft } from "../draft";

const store = new Map<string, string>();
const storage = (kept: Map<string, string>) => ({
  getItem: (k: string) => kept.get(k) ?? null,
  setItem: (k: string, v: string) => void kept.set(k, v),
  removeItem: (k: string) => void kept.delete(k),
});
/** A browser tab: the kept answers are shared by every tab, the note of whose they are is not. */
const openTab = () => {
  const session = storage(new Map());
  return () => vi.stubGlobal("sessionStorage", session);
};
const DAY = 24 * 60 * 60 * 1000;

beforeEach(() => {
  store.clear();
  vi.stubGlobal("localStorage", storage(store));
  openTab()();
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

  it("a received form removes its own answers, not those of a child begun in another tab", () => {
    const [first, second] = [openTab(), openTab()];
    first();
    saveDraft({ studentName: "Aisha Example" }, 1);
    forgetSentDraft("RLC-1");
    expect(readDraft(2)).toBeUndefined();

    second();
    saveDraft({ studentName: "Omar Example" }, 3);
    first();
    forgetSentDraft("RLC-1"); // the confirmation page reloaded
    expect(readDraft(4)).toEqual({ studentName: "Omar Example" });
  });

  it("the page of a received form, opened again, leaves the answers of a child begun since in the same tab", () => {
    saveDraft({ studentName: "Aisha Example" }, 1);
    forgetSentDraft("RLC-1");
    saveDraft({ studentName: "Omar Example" }, 2);
    forgetSentDraft("RLC-1"); // the browser's Back
    expect(readDraft(3)).toEqual({ studentName: "Omar Example" });
    forgetSentDraft("RLC-2");
    expect(store.size).toBe(0);
  });

  it("answers brought back and sent without a change are removed too", () => {
    saveDraft({ studentName: "Aisha Example" }, 1);
    openTab()();
    readDraft(2);
    forgetSentDraft("RLC-1");
    expect(store.size).toBe(0);
  });

  it("a browser that refuses storage does not break the form", () => {
    const refuse = () => {
      throw new Error("denied");
    };
    vi.stubGlobal("localStorage", { getItem: refuse, setItem: refuse, removeItem: refuse });
    expect(() => saveDraft({ studentName: "Aisha Example" })).not.toThrow();
    expect(() => forgetSentDraft("RLC-1")).not.toThrow();
    expect(readDraft()).toBeUndefined();
  });
});
