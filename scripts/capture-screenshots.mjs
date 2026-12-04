import { spawn, spawnSync } from "node:child_process";
import { mkdir, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { sha3_512 } from "js-sha3";

const root = fileURLToPath(new URL("..", import.meta.url));
const baseUrl = "http://localhost:3200";
const output = `${root}docs\\screenshots`;
await mkdir(output, { recursive: true });
const command = process.platform === "win32" ? (process.env.ComSpec || "cmd.exe") : "npm";
const args = process.platform === "win32" ? ["/d", "/c", "npm run dev -- -p 3200"] : ["run", "dev", "--", "-p", "3200"];
const server = spawn(command, args, { cwd: root, stdio: "inherit", windowsHide: true });
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });

async function waitForApp() {
  for (let i = 0; i < 100; i += 1) {
    try { await page.goto(baseUrl, { waitUntil: "networkidle", timeout: 5000 }); return; } catch { await new Promise((r) => setTimeout(r, 500)); }
  }
  throw new Error(`Servidor Next.js não iniciou em ${baseUrl}`);
}
async function role(value) { await page.getByLabel("Perfil de demonstração").selectOption(value); }
async function tab(name) { await page.getByRole("button", { name, exact: true }).first().click(); }
async function shot(name) { await page.screenshot({ path: `${output}\\${name}`, fullPage: true }); }
async function api(path, actor, body) {
  return page.request.post(`${baseUrl}${path}`, { headers: { "x-demo-role": actor, "Content-Type": "application/json" }, data: body });
}

try {
  await waitForApp();
  await tab("Cadastro"); await role("TITULAR"); await shot("01-cadastro-indicacao.png");
  await tab("1. Identificação"); await role("BENEFICIARIO"); await page.locator("label", { hasText: "Identificador sintético do beneficiário" }).locator("..").locator("input").fill("SILVA-02"); await page.getByRole("button", { name: /Consultar benefício/ }).click(); await shot("02-identificacao-beneficiario.png");
  const captureHash = sha3_512(`SCREENSHOT_CAPTURE_${Date.now()}`);
  await api("/api/cases/CASO-SILVA-001/actions", "BENEFICIARIO", { type: "UPLOAD_EVIDENCE", docType: "COMPROVACAO_VINCULO", fileName: "termo-ficticio.txt", sha3_512: captureHash });
  await tab("2. Comprovação"); await page.reload({ waitUntil: "networkidle" }); await tab("2. Comprovação"); await shot("03-comprovacao-hash-e-regras.png");
  await role("BENEFICIARIO"); await page.getByRole("button", { name: /Aprovar revisão/ }).click(); await shot("04-bloqueio-seguranca-owasp.png");
  const compare = page.getByRole("button", { name: /comparativo|comparar/i }).first(); if (await compare.count()) await compare.click(); await shot("05-comparativo-regras-ab.png");
  await api("/api/cases/CASO-SILVA-001/actions", "TESTEMUNHA_1", { type: "CONFIRM_WITNESS" });
  await api("/api/cases/CASO-SILVA-001/actions", "TESTEMUNHA_2", { type: "CONFIRM_WITNESS" });
  await api("/api/cases/CASO-SILVA-001/actions", "ANALISTA", { type: "ANALYST_REVIEW", decision: "APPROVED", note: "Regra fictícia conferida." });
  await api("/api/cases/CASO-SILVA-001/actions", "EXECUTOR", { type: "EXECUTE", destination: "PORTABILIDADE", idempotencyKey: "capture-silva" });
  await tab("3. Liberação"); await page.reload({ waitUntil: "networkidle" }); await role("EXECUTOR"); await tab("3. Liberação"); await shot("06-liberacao-partilha-e-execucao.png");
  await tab("Auditoria"); await role("AUDITOR"); await page.waitForTimeout(1000); await page.getByRole("heading", { name: /Trilha de auditoria/ }).waitFor({ state: "visible", timeout: 5000 }); await page.waitForTimeout(500); await shot("07-trilha-auditoria.png");
  for (const name of ["01-cadastro-indicacao.png", "02-identificacao-beneficiario.png", "03-comprovacao-hash-e-regras.png", "04-bloqueio-seguranca-owasp.png", "05-comparativo-regras-ab.png", "06-liberacao-partilha-e-execucao.png", "07-trilha-auditoria.png"]) { const info = await stat(`${output}\\${name}`); if (!info.size) throw new Error(`Screenshot vazio: ${name}`); }
} finally {
  await browser.close();
  if (process.platform === "win32" && server.pid) spawnSync("taskkill", ["/pid", String(server.pid), "/t", "/f"], { stdio: "ignore" });
  else server.kill();
}
