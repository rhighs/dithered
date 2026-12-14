import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts", "src/**/*.test.ts"],
    pool: "forks",
    poolOptions: {
      forks: {
        maxForks: 2,
      },
    },
  },
});
