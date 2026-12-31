import { unlinkSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const config = {
  app: {
    // Windowed, so the parity spec can size the viewport (the app ships fullscreen).
    windows: [{ title: "PowerBrave", fullscreen: false, width: 1200, height: 800, minWidth: 800, minHeight: 400 }],
    security: {
      capabilities: ["default", "e2e"],
    },
  },
};

const capabilityPath = "src-tauri/capabilities/e2e.json";
writeFileSync(capabilityPath, JSON.stringify({
  $schema: "../gen/schemas/desktop-schema.json",
  identifier: "e2e",
  description: "Extra permissions for the local WebdriverIO test build",
  windows: ["main"],
  permissions: ["wdio:default", "wdio-webdriver:default"],
}, null, 2));

try {
  const result = spawnSync(
    "cargo",
    ["build", "--manifest-path", "src-tauri/Cargo.toml", "--features", "e2e-tests"],
    {
      stdio: "inherit",
      env: { ...process.env, TAURI_CONFIG: JSON.stringify(config) },
    },
  );

  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} finally {
  unlinkSync(capabilityPath);
}
