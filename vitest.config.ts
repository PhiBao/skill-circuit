import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.ts", "src/**/*.test.ts"],
    environment: "node",
  },
});
