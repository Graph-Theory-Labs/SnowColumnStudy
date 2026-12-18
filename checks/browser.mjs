// Shared by the checks: Chromium with WebGPU on the real GPU, and a local server for dist/.
import { spawn } from "node:child_process";
import { chromium } from "playwright";

export const GPU_ARGS = ["--enable-unsafe-webgpu", "--enable-features=Vulkan,WebGPU,VulkanFromANGLE,DefaultANGLEVulkan",
  "--use-vulkan=native", "--use-angle=vulkan", "--use-webgpu-adapter=default", "--ignore-gpu-blocklist",
  "--disable-vulkan-surface", "--no-sandbox", "--disable-gpu-sandbox"];

export const launch = (args = GPU_ARGS) =>
  chromium.launch({ headless: true, ignoreDefaultArgs: ["--enable-unsafe-swiftshader"], args });

/** Serve a folder on 127.0.0.1 until this script exits. Returns its address. */
export async function serve(port, dir = new URL("../dist", import.meta.url).pathname) {
  const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "--directory", dir], { stdio: "ignore" });
  server.unref();
  process.on("exit", () => server.kill());
  const base = `http://127.0.0.1:${port}/`;
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(base)).ok) return base;
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`nothing at ${base} (has "npm run build" been run?)`);
}
