// The owner runs this once (docs/runbooks/go-live.md B5): makes the daily run's secret (ADR-047), puts it on the
// clipboard without showing it, and opens the page of Vercel it is pasted into.
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";

execFileSync("clip", { input: randomBytes(32).toString("base64url") });
execFileSync("rundll32", [
  "url.dll,FileProtocolHandler",
  "https://vercel.com/raiz-learning-centre/raiz-erp/settings/environment-variables",
]);
console.log(`The secret is copied. It is not shown here, and you never need to keep it.

In the page that opened now:
1. Press "Add Environment Variable".
2. Key: CRON_SECRET
3. Value: press Ctrl+V.
4. Environment: Production only. Switch "Sensitive" on.
5. Press Save.

It works from the next time the site is put live.

The same value goes to GitHub, as the repository secret CRON_SECRET (Settings, Secrets and variables, Actions), so the
hourly invitations run too. Paste it there before you copy anything else.`);
