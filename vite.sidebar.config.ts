import tailwindcss from "@tailwindcss/vite";
import { defineConfig, loadEnv } from "vite";

// Builds src/sidebar into dist/sidebar/sidebar.js and sidebar.css, which apps-script/Sidebar.html loads from the live site.
export default defineConfig(({ mode }) => {
  if (!loadEnv(mode, import.meta.dirname).VITE_WC_PROJECT_ID) {
    throw new Error("VITE_WC_PROJECT_ID is not set. Add it to site/.env, and in Vercel under Settings > Environment Variables.");
  }
  return {
    base: "./", // the sidebar runs on a Google address, so its parts must load relative to the script
    publicDir: false,
    plugins: [tailwindcss()],
    build: {
      outDir: "dist/sidebar",
      emptyOutDir: true,
      modulePreload: false,
      rollupOptions: {
        input: "src/sidebar/main.ts",
        output: {
          entryFileNames: "sidebar.js",
          chunkFileNames: "[name]-[hash].js",
          assetFileNames: ({ names }) => (names[0]?.endsWith(".css") ? "sidebar.css" : "[name]-[hash][extname]"),
        },
      },
    },
  };
});
