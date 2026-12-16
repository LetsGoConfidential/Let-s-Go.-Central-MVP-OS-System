import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const candidates = [process.env.CHROME_BIN, "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe"];
const executable = candidates.find((path) => path && existsSync(path));
if (!executable) throw new Error("Install Chrome or set CHROME_BIN to run browser smoke tests.");
const profile = await mkdtemp(join(tmpdir(), "central-browser-smoke-"));
const port = 3176;
const base = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(port)], {
  env: { ...process.env, NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:9", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_smoke_test" },
  stdio: "ignore", windowsHide: true,
});
let browser;
let socket;
let browserLog = "";

try {
  let ready = false;
  for (let attempt = 0; attempt < 80; attempt++) {
    if (server.exitCode !== null) throw new Error("Next.js exited before startup");
    try { if ((await fetch(`${base}/login`, { signal: AbortSignal.timeout(1000) })).ok) { ready = true; break; } } catch { /* Starting. */ }
    await delay(250);
  }
  if (!ready) throw new Error("Next.js startup timed out");
  browser = spawn(executable, ["--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
    "--remote-debugging-port=0", `--user-data-dir=${profile}`, ...(process.platform === "linux" ? ["--no-sandbox"] : []), "about:blank"],
  { stdio: ["ignore", "ignore", "pipe"], windowsHide: true });
  browser.stderr.on("data", (chunk) => { browserLog = (browserLog + chunk).slice(-5000); });
  const endpoint = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("Chrome startup timed out")), 15000);
    let output = "";
    browser.stderr.on("data", (chunk) => {
      output += chunk;
      const match = output.match(/DevTools listening on (ws:\/\/\S+)/);
      if (match) { clearTimeout(timeout); resolve(match[1]); }
    });
    browser.once("exit", (code) => { clearTimeout(timeout); reject(new Error(`Chrome exited: ${code}`)); });
    browser.once("error", (error) => { clearTimeout(timeout); reject(error); });
  });
  socket = new WebSocket(endpoint);
  await new Promise((resolve, reject) => { socket.addEventListener("open", resolve, { once: true }); socket.addEventListener("error", reject, { once: true }); });
  let id = 0;
  const pending = new Map();
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    const call = pending.get(message.id);
    if (!call) return;
    pending.delete(message.id);
    clearTimeout(call.timeout);
    if (message.error) call.reject(new Error(message.error.message)); else call.resolve(message.result);
  });
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const callId = ++id;
    const timeout = setTimeout(() => { pending.delete(callId); reject(new Error(`${method} timed out`)); }, 10000);
    pending.set(callId, { resolve, reject, timeout });
    socket.send(JSON.stringify({ id: callId, method, params, sessionId }));
  });
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  const page = (method, params) => send(method, params, sessionId);
  const evaluate = async (expression) => {
    const result = await page("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
    return result.result.value;
  };
  await page("Page.enable");
  await page("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await page("Page.navigate", { url: `${base}/preview/attendance-payroll` });
  let rendered = false;
  for (let attempt = 0; attempt < 80; attempt++) {
    if (await evaluate("document.readyState === 'complete' && !!document.querySelector('.people-roster-filters select')")) { rendered = true; break; }
    await delay(250);
  }
  assert.ok(rendered, "Attendance preview should render in Chrome");
  await delay(1000);
  if (process.env.BROWSER_SCREENSHOT) {
    const screenshot = await page("Page.captureScreenshot", { format: "png" });
    await writeFile(process.env.BROWSER_SCREENSHOT, Buffer.from(screenshot.data, "base64"));
  }
  assert.equal(await evaluate("document.querySelectorAll('[aria-labelledby=team-roster-heading] tbody tr').length"), 5);
  await evaluate("{ const select = document.querySelector('.people-roster-filters select'); select.value = 'Production'; select.dispatchEvent(new Event('change', { bubbles: true })); }");
  await delay(300);
  assert.equal(await evaluate("document.querySelectorAll('[aria-labelledby=team-roster-heading] tbody tr').length"), 2, "Department filter should update the rendered roster");
  await evaluate("{ const select = document.querySelector('.people-roster-filters select'); select.value = ''; select.dispatchEvent(new Event('change', { bubbles: true })); }");
  for (const [section, heading] of [["attendance", "Team attendance roster"], ["leave", "Leave & time off"], ["payroll", "Latest payroll breakdown"], ["documents", "HR documents"]]) {
    await evaluate(`document.querySelector('.people-subnav a[href="/preview/attendance-payroll?section=${section}"]').click()`);
    let selected = false;
    for (let attempt = 0; attempt < 80; attempt++) {
      if (await evaluate(`document.querySelector('.people-subnav a[aria-current="page"]')?.getAttribute('href') === '/preview/attendance-payroll?section=${section}' && [...document.querySelectorAll('h2')].some(h => h.textContent === ${JSON.stringify(heading)})`)) { selected = true; break; }
      await delay(250);
    }
    assert.ok(selected, `${section} tab should display its own content`);
  }
  await page("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await delay(300);
  assert.ok(await evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"), "Mobile page should not overflow horizontally");
  console.log("PASS Chrome attendance preview, interactive department filter, and mobile layout");
  await send("Browser.close");
} catch (error) {
  console.error(browserLog);
  throw error;
} finally {
  socket?.close();
  browser?.kill();
  server.kill();
  await delay(500);
  await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
}
