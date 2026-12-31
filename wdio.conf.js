import { spawn } from "node:child_process";

let viteProcess;

async function isViteReady() {
  try {
    const response = await fetch("http://127.0.0.1:1420");
    return response.ok;
  } catch {
    return false;
  }
}

async function waitForVite() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (await isViteReady()) return;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error("Vite did not become ready on http://127.0.0.1:1420");
}

export const config = {
  runner: "local",
  specs: ["./e2e/**/*.spec.js"],
  maxInstances: 1,
  services: [["@wdio/tauri-service", {
    appBinaryPath: "./src-tauri/target/debug/osiris",
    driverProvider: "embedded",
    captureFrontendLogs: true,
  }]],
  capabilities: [{
    browserName: "tauri",
    "tauri:options": { application: "./src-tauri/target/debug/osiris" },
  }],
  framework: "mocha",
  reporters: ["spec"],
  logLevel: "warn",
  mochaOpts: { ui: "bdd", timeout: 1200000 },
  async onPrepare() {
    if (!(await isViteReady())) {
      viteProcess = spawn("npm", ["run", "dev", "--", "--host", "127.0.0.1"], {
        stdio: "inherit",
        env: { ...process.env, VITE_WDIO_TEST: "1" },
      });
    }
    await waitForVite();
  },
  async onComplete() {
    viteProcess?.kill("SIGTERM");
  },
};
