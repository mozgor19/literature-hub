import { fileURLToPath } from "node:url"
import { defineConfig } from "vitest/config"

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    include: ["tests/**/*.test.ts"],
    setupFiles: ["tests/setup.ts"],
    // Dummy values: unit tests never contact a real service.
    env: {
      NEXT_PUBLIC_SUPABASE_URL: "http://localhost:1",
      SUPABASE_SERVICE_ROLE_KEY: "test",
      NEXTAUTH_SECRET: "test-secret",
      AI_KEY_ENCRYPTION_SECRET: "",
    },
  },
})
