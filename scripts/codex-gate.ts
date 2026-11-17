// Decides whether Codex has passed a PR's head commit; .github/workflows/auto-merge.yml runs it (ADR-016).
// Usage: GH_REPO=owner/name GH_TOKEN=… node scripts/codex-gate.ts <pr number> <head sha>  → green | red | wait
import { pathToFileURL } from "node:url";

export type Gate = "green" | "red" | "wait";
export type Item = { user?: { login?: string } | null; body?: string | null; commit_id?: string };
type Get = (path: string) => Promise<Item[]>;

const CODEX = "chatgpt-codex-connector[bot]";
// Codex keeps one summary comment; this line in it records the last commit it reviewed and how far it got.
const STATE = /codex-review-state:v1 (\{.*\}) -->/;

/** green: Codex finished reviewing `head` and posted no review on it (it posts one only for P0/P1 findings);
 *  red: it did; wait: no finished review of `head` yet, or a state that cannot be read. */
export function codexGate(head: string, comments: Item[], reviews: Item[]): Gate {
  let reviewed: string | undefined;
  for (const comment of comments) {
    const json = comment.user?.login === CODEX ? comment.body?.match(STATE)?.[1] : undefined;
    if (!json) continue;
    let state: { status?: string; commit_sha?: string } | undefined;
    try {
      state = JSON.parse(json).code_review;
    } catch {
      return "wait";
    }
    if (state?.status === "completed") reviewed = state.commit_sha;
  }
  if (!head || reviewed !== head) return "wait";
  return reviews.some((review) => review.user?.login === CODEX && review.commit_id === head) ? "red" : "green";
}

export async function decide(pr: string, head: string, get: Get): Promise<Gate> {
  try {
    const [comments, reviews] = await Promise.all([get(`issues/${pr}/comments`), get(`pulls/${pr}/reviews`)]);
    return codexGate(head, comments, reviews);
  } catch (error) {
    console.error(`codex gate: ${error}`); // an unreadable API is never evidence of a clean review
    return "wait";
  }
}

async function github(path: string): Promise<Item[]> {
  const items: Item[] = [];
  for (let page = 1; ; page++) {
    const url = `https://api.github.com/repos/${process.env.GH_REPO}/${path}?per_page=100&page=${page}`;
    const res = await fetch(url, {
      headers: { authorization: `Bearer ${process.env.GH_TOKEN}`, accept: "application/vnd.github+json" },
    });
    if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
    const batch = (await res.json()) as Item[];
    items.push(...batch);
    if (batch.length < 100) return items;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(await decide(process.argv[2] ?? "", process.argv[3] ?? "", github));
}
