import path from "node:path";
import { defineConfig } from "vite";

export default defineConfig({
  base: "/recamans/",
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  build: { target: "es2022" },
});
