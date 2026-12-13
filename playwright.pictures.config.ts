// Trial branch only, never merged (see .github/workflows/pictures.yml).
import base from "./playwright.config";

const config = { ...base, testDir: "tests/pictures" };
export default config;
