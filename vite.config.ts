// The project's vite preset already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";

export default defineConfig({
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
  // BUG-012 fix (owner-approved 2026-09-26): the preset must NOT be `cloudflare-module`.
  // The backend hashes passwords with @node-rs/argon2, a native N-API addon that a workerd target
  // cannot bundle -- the build died with
  //   [UNLOADABLE_DEPENDENCY] Could not load .../argon2.win32-x64-msvc.node (stream did not contain valid UTF-8)
  // The preset is hardcoded by the vendored build plugin, which also deletes NITRO_PRESET/SERVER_PRESET
  // from the environment, so it can only be overridden here.
  // This app targets Node + MariaDB, so the Node preset is the correct target: with it all three
  // environments build (client + ssr + nitro) and a real server bundle is produced.
  nitro: { preset: "node-server" },
});
