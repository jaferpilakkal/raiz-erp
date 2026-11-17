import { describe, expect, it } from "vitest";
import { codexGate, decide, type Item } from "../codex-gate";

const CODEX = "chatgpt-codex-connector[bot]";
const HEAD = "b".repeat(40);
const OLD = "a".repeat(40);

const summary = (commit: string, status = "completed", login = CODEX): Item => ({
  user: { login },
  body: `<!-- codex-pull-request-review-summary -->\n<!-- codex-review-state:v1 {"code_review":{"commit_sha":"${commit}","has_any_findings":true,"has_unresolved_findings":true,"status":"${status}"},"security_review":{"commit_sha":null}} -->\n\n## Codex Review Summary`,
});
const review = (commit: string, login = CODEX): Item => ({ user: { login }, commit_id: commit, body: "Codex Review" });

describe("codexGate", () => {
  it("is green when Codex finished the head commit and its only findings are on older commits", () => {
    expect(codexGate(HEAD, [summary(HEAD)], [review(OLD)])).toBe("green");
  });

  it("is red when Codex posted a review (P0/P1 findings) on the head commit", () => {
    expect(codexGate(HEAD, [summary(HEAD)], [review(OLD), review(HEAD)])).toBe("red");
  });

  it("waits while the last finished review is of an older commit", () => {
    expect(codexGate(HEAD, [summary(OLD)], [])).toBe("wait");
  });

  it("waits while the review of the head commit is still running", () => {
    expect(codexGate(HEAD, [summary(HEAD, "in_progress")], [])).toBe("wait");
  });

  it("waits when Codex has not commented at all", () => {
    expect(codexGate(HEAD, [{ user: { login: "vercel[bot]" }, body: "preview" }], [])).toBe("wait");
  });

  it("ignores a review state or review written by anyone but Codex", () => {
    expect(codexGate(HEAD, [summary(HEAD, "completed", "jaferpilakkal")], [])).toBe("wait");
    expect(codexGate(HEAD, [summary(HEAD)], [review(HEAD, "jaferpilakkal")])).toBe("green");
  });

  it("waits on a state it cannot read, and without a head commit", () => {
    const broken = { user: { login: CODEX }, body: "<!-- codex-review-state:v1 {not json} -->" };
    expect(codexGate(HEAD, [summary(HEAD), broken], [])).toBe("wait");
    expect(codexGate("", [summary("")], [])).toBe("wait");
  });
});

describe("decide", () => {
  it("waits when the GitHub API fails, whatever else it read", async () => {
    const get = async (path: string) => {
      if (path.startsWith("pulls/")) throw new Error("HTTP 503");
      return [summary(HEAD)];
    };
    expect(await decide("7", HEAD, get)).toBe("wait");
  });

  it("reads the PR's comments and reviews and applies the gate", async () => {
    const seen: string[] = [];
    const get = async (path: string) => {
      seen.push(path);
      return path.startsWith("issues/") ? [summary(HEAD)] : [];
    };
    expect(await decide("7", HEAD, get)).toBe("green");
    expect(seen.sort()).toEqual(["issues/7/comments", "pulls/7/reviews"]);
  });
});
