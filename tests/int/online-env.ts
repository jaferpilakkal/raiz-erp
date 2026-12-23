// Made-up Nomod settings, before anything reads the environment (it is read once): the first import of `./online`.
import "./setup";

export const API = "http://127.0.0.1:1/nomod";
export const secretOf = (code: string) => `whsec_${Buffer.from(`made-up secret of ${code}`).toString("base64")}`;
for (const code of ["RLC", "RZG"]) {
  process.env[`NOMOD_KEY_${code}`] = `made-up-key-${code}`;
  process.env[`NOMOD_WEBHOOK_SECRET_${code}`] = secretOf(code);
}
process.env.NOMOD_API_URL = API;
