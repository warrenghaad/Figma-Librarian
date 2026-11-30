import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import Ajv from "ajv";
import { emptyKnowledge, type KnowledgeStore } from "@workspace/wireframe-librarian";
import { findManifestPath } from "./manifest";

export const knowledgePath = () => path.join(path.dirname(findManifestPath()), "knowledge.json");
let queue = Promise.resolve();
let validator: ReturnType<Ajv["compile"]> | undefined;
async function validate(data: KnowledgeStore) {
  if (!validator) validator = new Ajv({ strict: false }).compile(JSON.parse(await fs.readFile(path.join(path.dirname(knowledgePath()), "knowledge.schema.json"), "utf8")));
  if (!validator(data)) throw new Error(`Invalid knowledge data: ${JSON.stringify(validator.errors)}`);
  for (const collection of [data.assets, data.sources, data.assertions, data.relationships, data.definitions, data.rules, data.jobs]) {
    if (new Set(collection.map(r => r.id)).size !== collection.length) throw new Error("Duplicate knowledge record IDs");
  }
}
export async function readKnowledge(): Promise<KnowledgeStore> {
  try {
    const data = JSON.parse(await fs.readFile(knowledgePath(), "utf8"));
    await validate(data);
    return data;
  } catch (e: any) {
    if (e.code === "ENOENT") return emptyKnowledge();
    throw e;
  }
}
/** Serialized atomic replacement: readers see the old or new complete JSON. */
export function editKnowledge<T>(edit: (store: KnowledgeStore) => T | Promise<T>): Promise<T> {
  const run = queue.then(async () => {
    const store = await readKnowledge();
    const result = await edit(store);
    await validate(store);
    const tmp = `${knowledgePath()}.${randomUUID()}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(store, null, 2));
    await fs.rename(tmp, knowledgePath());
    return result;
  });
  queue = run.then(() => undefined, () => undefined);
  return run;
}
