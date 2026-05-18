import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";
import packageJson from "./package.json";

const tauriHost = process.env.TAURI_DEV_HOST;

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const platform = process.env.TAURI_ENV_PLATFORM ?? "";

  return {
    cacheDir: path.resolve(__dirname, "../../target/vite"),
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./src"),
        "@app": path.resolve(__dirname, "./src"),
        "@assets": path.resolve(__dirname, "../assets"),
      },
    },
    define: {
      IS_TAURI: JSON.stringify(Boolean(process.env.IS_TAURI)),
      IS_DEV: JSON.stringify(Boolean(process.env.IS_DEV)),
      IS_WEB_APP: JSON.stringify(false),
      IS_MACOS: JSON.stringify(platform.includes("darwin")),
      IS_WINDOWS: JSON.stringify(platform.includes("windows")),
      IS_LINUX: JSON.stringify(platform.includes("linux")),
      IS_IOS: JSON.stringify(platform.includes("ios")),
      IS_ANDROID: JSON.stringify(platform.includes("android")),
      PLATFORM: JSON.stringify(platform || undefined),
      VERSION: JSON.stringify(packageJson.version),
      DEFAULT_ODYSSEY_SERVER: JSON.stringify(
        env.ODYSSEY_SERVER_URL || "http://127.0.0.1:9922",
      ),
    },
    clearScreen: false,
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes("node_modules")) return;

            if (
              id.includes("react-markdown") ||
              id.includes("remark-gfm") ||
              id.includes("remark-math") ||
              id.includes("rehype-katex") ||
              id.includes("rehype-raw")
            ) {
              return "markdown";
            }

            if (id.includes("@tauri-apps/api")) return "tauri";
            if (id.includes("katex")) return "katex";
            if (
              id.includes("@radix-ui") ||
              id.includes("@floating-ui") ||
              id.includes("cmdk") ||
              id.includes("embla-carousel-react") ||
              id.includes("sonner")
            ) {
              return "ui";
            }
            if (id.includes("react-router-dom")) return "router";
            if (id.includes("zustand")) return "state";
            if (id.includes("@phosphor-icons")) return "icons";
          },
        },
      },
    },
    server: {
      port: 1420,
      strictPort: true,
      host: tauriHost ?? "127.0.0.1",
      hmr: tauriHost
        ? {
            protocol: "ws",
            host: tauriHost,
            port: 1421,
          }
        : undefined,
      fs: {
        allow: [
          path.resolve(__dirname),
          path.resolve(__dirname, "../assets"),
          path.resolve(__dirname, "../refrence"),
        ],
      },
      watch: {
        ignored: ["**/src-tauri/**"],
        usePolling: true,
      },
    },
  };
});
