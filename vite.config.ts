import { defineConfig } from "vite";
import { kitConfig } from "./src/kit.config";
import { workshopKit } from "./src/kit/vite";
import { contentSecurityPolicy } from "./vite.csp";

// Served at https://anthonymerx.github.io/officina/
export default defineConfig({
  base: "/officina/",
  // The kit's pre-paint settings script goes in first; the policy then allows it by hash.
  plugins: [workshopKit(kitConfig), contentSecurityPolicy()],
  build: {
    outDir: "dist",
    emptyOutDir: true,
    sourcemap: true,
  },
});
