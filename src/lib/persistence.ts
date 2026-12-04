import { get, put } from "@vercel/blob";
import { mkdir, readFile, writeFile, rename, open, unlink } from "node:fs/promises";
import { join } from "node:path";
import { createHash, randomUUID } from "node:crypto";

export async function readRecord<T>(key: string): Promise<{ value: T; etag: string } | null> {
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    const result = await get(`${key}.json`, { access: "private", useCache: false });
    if (!result || !result.stream) return null;
    // Blob's private-download API can return a weak validator (W/"...").
    // Conditional PUT uses strong If-Match, so normalize before retaining it.
    return { value: await new Response(result.stream).json() as T, etag: result.blob.etag.replace(/^W\//, "") };
  }
  if (process.env.VERCEL) throw new Error("STORAGE_UNAVAILABLE: Configure o armazenamento da demonstração.");
  try {
    const raw = await readFile(join(process.cwd(), ".demo-data", `${key}.json`), "utf8");
    return { value: JSON.parse(raw), etag: createHash("sha256").update(raw).digest("hex") };
  } catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return null; throw error; }
}

export async function writeRecord(key: string, value: unknown, etag?: string) {
  const raw = JSON.stringify(value);
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    const result = await put(`${key}.json`, raw, { access: "private", addRandomSuffix: false, allowOverwrite: Boolean(etag), ...(etag ? { ifMatch: etag } : {}), contentType: "application/json" });
    return result.etag;
  }
  if (process.env.VERCEL) throw new Error("STORAGE_UNAVAILABLE");
  const dir = join(process.cwd(), ".demo-data");
  await mkdir(dir, { recursive: true });
  const target = join(dir, `${key}.json`);
  const guard = `${target}.lock`;
  const handle = await open(guard, "wx").catch(() => { throw new Error("CONCURRENCY_CONFLICT: Aguarde a operação atual e tente novamente."); });
  try {
    const current = await readRecord(key);
    if (etag ? current?.etag !== etag : Boolean(current)) throw new Error("CONCURRENCY_CONFLICT");
    const temporary = `${target}.${randomUUID()}.tmp`;
    await writeFile(temporary, raw, "utf8");
    await rename(temporary, target);
    return createHash("sha256").update(raw).digest("hex");
  } finally { await handle.close(); await unlink(guard); }
}

export async function withLease<T>(key: string, callback: () => Promise<T>) {
  const current = await readRecord<{ until: number }>(`lock-${key}`);
  if (current && current.value.until > Date.now()) throw new Error("CONCURRENCY_CONFLICT: Outra operação está em andamento. Aguarde alguns segundos.");
  const etag = await writeRecord(`lock-${key}`, { until: Date.now() + 180000 }, current?.etag);
  try { return await callback(); }
  finally { await writeRecord(`lock-${key}`, { until: 0 }, etag); }
}
