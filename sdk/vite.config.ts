import { defineConfig } from "vite"
import { resolve } from "path"
import dts from "vite-plugin-dts"

export default defineConfig(({ mode }) => ({
  plugins: [
    dts({
      include: ["src/**/*"],
      outDir: "dist",
      rollupTypes: true,
    }),
  ],
  envPrefix: "SI_VIEWER_",
  build: {
    lib: {
      entry: resolve(__dirname, "src/index.ts"),
      name: "SIViewerWidget",
      formats: ["iife"],
      fileName: () => "si-viewer-widget.js",
    },
    minify: "terser",
    terserOptions: {
      compress: {
        drop_console: false,
        drop_debugger: true,
      },
      mangle: {
        keep_classnames: true,
        keep_fnames: false,
      },
    },
    sourcemap: mode === "development",
    outDir: "dist",
    emptyOutDir: true,
  },
}))
