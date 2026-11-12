import {defineConfig} from "vitest/config";

// Unit tests for pure helpers only (no React Native runtime): node env.
export default defineConfig({
  test: {
    environment: "node",
    include: ["utils/**/*.test.ts"],
  },
});
