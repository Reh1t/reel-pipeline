#!/usr/bin/env node
/**
 * Record your own Android app for a launch video, on this computer (Android Emulator + adb, both free).
 *
 *   node scripts/device/android.mjs setup            Play Store image + a Pixel-sized emulator ("nollaframe_pixel")
 *   node scripts/device/android.mjs start            boot it (sign in to Google Play once, install your app)
 *   node scripts/device/android.mjs clean            clean status bar for filming: 9:41, full battery and signal, no icons
 *   node scripts/device/android.mjs record <name>    record the screen (press Enter to stop; max 180 s) -> out/recordings/<name>.mp4
 *   node scripts/device/android.mjs shot <name>      screenshot -> out/recordings/<name>.png
 *   node scripts/device/android.mjs unclean          leave demo mode
 *   node scripts/device/android.mjs stop             shut the emulator down
 *
 * Options: --avd <name> (default nollaframe_pixel), --api <level> (default 36), --bitrate <Mbps> (default 16).
 * Needs the Android SDK (Android Studio installs it; or set ANDROID_HOME) and hardware acceleration
 * (Windows: the "Windows Hypervisor Platform" feature). Only record apps you own or may show.
 */
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
);
const OUT = path.join(ROOT, "out", "recordings");
const WIN = process.platform === "win32";

const [cmd, ...rest] = process.argv.slice(2);
const opts = {};
const pos = [];
for (let i = 0; i < rest.length; i += 1) {
  if (rest[i].startsWith("--"))
    opts[rest[i].slice(2)] =
      rest[i + 1] && !rest[i + 1].startsWith("--") ? rest[++i] : true;
  else pos.push(rest[i]);
}
const AVD = opts.avd || "nollaframe_pixel";
const API = String(opts.api || "36");
const IMAGE = `system-images;android-${API};google_apis_playstore;x86_64`;

function sdkRoot() {
  const home = os.homedir();
  const candidates = [
    process.env.ANDROID_HOME,
    process.env.ANDROID_SDK_ROOT,
    WIN ? path.join(process.env.LOCALAPPDATA || "", "Android", "Sdk") : "",
    path.join(home, "Library", "Android", "sdk"),
    path.join(home, "Android", "Sdk"),
  ].filter(Boolean);
  const installed = candidates.filter((p) =>
    fs.existsSync(path.join(p, "platform-tools")),
  );
  // The SDK's .bat tools run through cmd.exe, which would treat these characters in the path as commands.
  const unsafe = (p) => WIN && /[&|<>^%"]/.test(p);
  const found = installed.find((p) => !unsafe(p));
  if (!found)
    fail(
      installed.length
        ? `Android SDK path has a character cmd.exe treats as a command (& | < > ^ % "): ${installed[0]}. Move the SDK or point ANDROID_HOME to a plain path.`
        : "Android SDK not found. Install Android Studio (it installs the SDK) or set ANDROID_HOME.",
    );
  return found;
}
const SDK = sdkRoot();
const bin = (...p) => path.join(SDK, ...p);
const ADB = bin("platform-tools", WIN ? "adb.exe" : "adb");
const EMULATOR = bin("emulator", WIN ? "emulator.exe" : "emulator");
const SDKMANAGER = bin(
  "cmdline-tools",
  "latest",
  "bin",
  WIN ? "sdkmanager.bat" : "sdkmanager",
);
const AVDMANAGER = bin(
  "cmdline-tools",
  "latest",
  "bin",
  WIN ? "avdmanager.bat" : "avdmanager",
);

function fail(msg) {
  console.error(`device: ${msg}`);
  process.exit(1);
}
function run(file, args, { input, quiet = false } = {}) {
  // Windows runs the SDK's .bat tools through cmd.exe (all arguments here are fixed, not user text).
  const viaCmd = WIN && file.endsWith(".bat");
  const r = viaCmd
    ? spawnSync("cmd.exe", ["/d", "/c", file, ...args], {
        encoding: "utf8",
        input,
      })
    : spawnSync(file, args, { encoding: "utf8", input });
  if (!quiet && r.status !== 0)
    fail(
      `${path.basename(file)} ${args.join(" ")} failed:\n${(r.stderr || r.stdout || "").trim()}`,
    );
  return (r.stdout || "").trim();
}
const adb = (...args) => run(ADB, args);
const sh = (command) => run(ADB, ["shell", command]);

function avdDir() {
  return path.join(
    process.env.ANDROID_AVD_HOME || path.join(os.homedir(), ".android", "avd"),
    `${AVD}.avd`,
  );
}

function setup() {
  if (!fs.existsSync(SDKMANAGER))
    fail(
      "Android SDK command-line tools are missing: Android Studio > SDK Manager > SDK Tools > Android SDK Command-line Tools.",
    );
  if (!fs.existsSync(bin(...IMAGE.split(";")))) {
    console.log(`Downloading ${IMAGE} (about 2 GB)…`);
    run(SDKMANAGER, [IMAGE], { input: "y\n".repeat(10) });
  }
  if (!fs.existsSync(avdDir())) {
    console.log(`Creating emulator "${AVD}" (Pixel 7 screen, 1080x2400)…`);
    run(
      AVDMANAGER,
      ["create", "avd", "-n", AVD, "-k", IMAGE, "-d", "pixel_7", "--force"],
      { input: "no\n" },
    );
  }
  // Filming settings: real keyboard input, host GPU, enough RAM, no frame around the screen.
  const ini = path.join(avdDir(), "config.ini");
  const want = {
    "PlayStore.enabled": "true",
    "hw.keyboard": "yes",
    "hw.gpu.enabled": "yes",
    "hw.gpu.mode": "host",
    "hw.ramSize": "4096",
    showDeviceFrame: "no",
    "fastboot.forceColdBoot": "no",
  };
  const lines = fs
    .readFileSync(ini, "utf8")
    .split(/\r?\n/)
    .filter((l) => l && !(l.split("=")[0].trim() in want));
  fs.writeFileSync(
    ini,
    [...lines, ...Object.entries(want).map(([k, v]) => `${k}=${v}`), ""].join(
      "\n",
    ),
  );
  const accel = spawnSync(EMULATOR, ["-accel-check"], { encoding: "utf8" });
  const ok = accel.status === 0;
  console.log(
    `Emulator "${AVD}" is ready. Hardware acceleration: ${ok ? "OK" : "MISSING"}`,
  );
  if (!ok) {
    console.log(
      WIN
        ? "Turn on Windows Hypervisor Platform once (PowerShell as Administrator), then restart:\n  Enable-WindowsOptionalFeature -Online -FeatureName HypervisorPlatform -All"
        : "Enable KVM (Linux) or use an Apple-silicon/Intel Mac with the default hypervisor.",
    );
  }
}

function booted() {
  const r = spawnSync(ADB, ["shell", "getprop", "sys.boot_completed"], {
    encoding: "utf8",
  });
  return r.status === 0 && r.stdout.trim() === "1";
}

async function start() {
  if (!fs.existsSync(avdDir()))
    fail(
      `no emulator "${AVD}" yet; run: node scripts/device/android.mjs setup`,
    );
  if (booted()) return console.log("Emulator already running.");
  const child = spawn(
    EMULATOR,
    ["-avd", AVD, "-gpu", "host", "-no-boot-anim", "-no-snapshot-save"],
    { detached: true, stdio: "ignore" },
  );
  child.unref();
  console.log(`Booting "${AVD}"…`);
  run(ADB, ["wait-for-device"]);
  const t0 = Date.now();
  while (!booted()) {
    if (Date.now() - t0 > 240_000)
      fail("the emulator did not finish booting within 4 minutes");
    await new Promise((r) => setTimeout(r, 2000));
  }
  console.log("Ready. First time: open Play Store, sign in, install your app.");
}

function clean() {
  sh("settings put global sysui_demo_allowed 1");
  const demo = (command, extras) =>
    sh(
      `am broadcast -a com.android.systemui.demo -e command ${command} ${extras}`,
    );
  demo("enter", "");
  demo("clock", "-e hhmm 0941");
  demo("battery", "-e level 100 -e plugged false");
  demo("network", "-e wifi show -e level 4 -e fully true");
  demo("network", "-e mobile show -e datatype none -e level 4 -e fully true");
  demo("notifications", "-e visible false");
  demo(
    "status",
    "-e volume hide -e bluetooth hide -e location hide -e alarm hide -e sync hide -e mute hide -e speakerphone hide -e tty hide -e eri hide",
  );
  console.log(
    "Status bar cleaned (9:41, full battery and signal, no notification icons).",
  );
}

function unclean() {
  sh("am broadcast -a com.android.systemui.demo -e command exit");
  console.log("Demo mode off.");
}

async function record(name) {
  if (!name) fail("record needs a name, e.g. record onboarding");
  if (!booted())
    fail("no running emulator; run: node scripts/device/android.mjs start");
  fs.mkdirSync(OUT, { recursive: true });
  const remote = `/sdcard/nf-${name}.mp4`;
  const bitrate = Math.round(Number(opts.bitrate || 16) * 1_000_000);
  const rec = spawn(
    ADB,
    [
      "shell",
      "screenrecord",
      "--bit-rate",
      String(bitrate),
      "--time-limit",
      "180",
      remote,
    ],
    { stdio: "ignore" },
  );
  console.log(`Recording "${name}"… press Enter to stop (max 180 s).`);
  const rl = readline.createInterface({ input: process.stdin });
  await new Promise((resolve) => {
    rl.once("line", resolve);
    rec.once("exit", resolve);
  });
  rl.close();
  // Stop screenrecord with SIGINT on the device so it finalizes the MP4.
  spawnSync(ADB, ["shell", "pkill", "-INT", "screenrecord"]);
  await new Promise((r) => (rec.exitCode === null ? rec.once("exit", r) : r()));
  await new Promise((r) => setTimeout(r, 800));
  const local = path.join(OUT, `${name}.mp4`);
  adb("pull", remote, local);
  sh(`rm ${remote}`);
  console.log(`Saved ${local}`);
}

function shot(name) {
  if (!name) fail("shot needs a name, e.g. shot home");
  if (!booted())
    fail("no running emulator; run: node scripts/device/android.mjs start");
  fs.mkdirSync(OUT, { recursive: true });
  const local = path.join(OUT, `${name}.png`);
  const r = spawnSync(ADB, ["exec-out", "screencap", "-p"], {
    maxBuffer: 64 * 1024 * 1024,
  });
  if (r.status !== 0) fail("screencap failed");
  fs.writeFileSync(local, r.stdout);
  console.log(`Saved ${local}`);
}

function stop() {
  spawnSync(ADB, ["emu", "kill"]);
  console.log("Emulator stopped.");
}

const commands = {
  setup,
  start,
  clean,
  unclean,
  record: () => record(pos[0]),
  shot: () => shot(pos[0]),
  stop,
};
if (!commands[cmd]) {
  console.log(
    fs
      .readFileSync(fileURLToPath(import.meta.url), "utf8")
      .split("*/")[0]
      .replace(/^#!.*\n\/\*\*\n?/, "")
      .replace(/^ \* ?/gm, ""),
  );
  process.exit(cmd ? 2 : 0);
}
await commands[cmd]();
