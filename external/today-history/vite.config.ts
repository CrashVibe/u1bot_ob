import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// https://vite.dev/config/
export default defineConfig({
  base: "./",
  // 覆盖根 tsconfig 中供 Koishi 元素使用的 jsxImportSource
  plugins: [react({ jsxImportSource: "react" }), tailwindcss()]
});
