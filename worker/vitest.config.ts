import { readFileSync } from "node:fs";
import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";
import type { Plugin } from "vitest/config";

const SUFIXO_BYTES = "?bytes";

function importarBytes(): Plugin {
  return {
    name: "importar-bytes",
    enforce: "pre",
    load(id) {
      if (!id.endsWith(SUFIXO_BYTES)) {
        return null;
      }
      const base64 = readFileSync(id.slice(0, -SUFIXO_BYTES.length)).toString("base64");
      return `export default Uint8Array.from(atob("${base64}"), (letra) => letra.charCodeAt(0));`;
    },
  };
}

export default defineConfig({
  test: {
    projects: [
      {
        plugins: [importarBytes(), cloudflareTest({ wrangler: { configPath: "./wrangler.test.jsonc" } })],
        test: {
          name: "worker",
          include: ["tests/worker/**/*.test.ts"],
          testTimeout: 30000,
        },
      },
      {
        test: {
          name: "node",
          environment: "node",
          include: ["tests/node/**/*.test.ts"],
          testTimeout: 30000,
        },
      },
    ],
  },
});