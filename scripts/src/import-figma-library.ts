/**
 * FI-19: command-line wrapper around @workspace/figma-importer.
 *
 *   pnpm --filter @workspace/scripts run import:figma -- --fixture lib/figma-importer/fixtures/sample-file.json --organization acme
 *   FIGMA_ACCESS_TOKEN=... pnpm --filter @workspace/scripts run import:figma -- --figma-file <key or URL> --organization acme
 *
 * The token is read only from FIGMA_ACCESS_TOKEN, never from arguments (they end up in shell history).
 * Exit codes: 0 imported and valid, 1 imported but invalid, 2 bad arguments or the import could not run.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  assertFigmaFile,
  importFromFigma,
  parseFigmaFileKey,
  runImport,
  toRegistryRows,
  type ImportResult,
} from "@workspace/figma-importer";

export interface CliArgs {
  source: { kind: "figma"; fileKey: string } | { kind: "fixture"; path: string };
  organization: string;
  libraryName?: string;
  output: string;
  withRows: boolean;
}

const FLAGS_WITH_VALUES = ["--figma-file", "--fixture", "--organization", "--library-name", "--output"] as const;
const BOOLEAN_FLAGS = ["--rows"] as const;

/** Pure: argv (without node and script) -> CliArgs, or a list of problems. */
export function parseCliArgs(argv: string[]): { ok: true; args: CliArgs } | { ok: false; errors: string[] } {
  const values: Record<string, string> = {};
  const flags = new Set<string>();
  const errors: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--") continue;
    if ((BOOLEAN_FLAGS as readonly string[]).includes(arg)) {
      flags.add(arg);
    } else if ((FLAGS_WITH_VALUES as readonly string[]).includes(arg)) {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith("--")) errors.push(`${arg} needs a value`);
      else values[arg] = value;
      i++;
    } else {
      errors.push(`Unknown argument: ${arg}`);
    }
  }

  const figmaFile = values["--figma-file"];
  const fixture = values["--fixture"];
  if (!!figmaFile === !!fixture) errors.push("Give exactly one of --figma-file or --fixture");
  if (!values["--organization"]) errors.push("--organization is required");

  let source: CliArgs["source"] | undefined;
  if (figmaFile) {
    try {
      source = { kind: "figma", fileKey: parseFigmaFileKey(figmaFile) };
    } catch (err) {
      errors.push((err as Error).message);
    }
  } else if (fixture) {
    source = { kind: "fixture", path: fixture };
  }

  if (errors.length || !source) return { ok: false, errors };
  return {
    ok: true,
    args: {
      source,
      organization: values["--organization"],
      libraryName: values["--library-name"],
      output: values["--output"] ?? "./imported-library.json",
      withRows: flags.has("--rows"),
    },
  };
}

async function runCli(argv: string[], env: NodeJS.ProcessEnv): Promise<number> {
  const parsed = parseCliArgs(argv);
  if (!parsed.ok) {
    for (const e of parsed.errors) console.error(`error: ${e}`);
    return 2;
  }
  const { args } = parsed;
  const now = new Date().toISOString();

  let result: ImportResult;
  try {
    if (args.source.kind === "fixture") {
      const file = assertFigmaFile(JSON.parse(readFileSync(resolve(args.source.path), "utf8")));
      result = runImport(file, { figmaFileKey: "fixture", organization: args.organization, libraryName: args.libraryName, now });
    } else {
      const accessToken = env.FIGMA_ACCESS_TOKEN;
      if (!accessToken) {
        console.error("error: set FIGMA_ACCESS_TOKEN to import from Figma");
        return 2;
      }
      result = await importFromFigma({
        figmaFileKey: args.source.fileKey,
        organization: args.organization,
        libraryName: args.libraryName,
        now,
        accessToken,
      });
    }
  } catch (err) {
    console.error(`error: ${err instanceof Error ? err.message : String(err)}`);
    return 2;
  }

  const output = resolve(args.output);
  const payload = args.withRows ? { ...result, registryRows: toRegistryRows(result) } : result;
  writeFileSync(output, JSON.stringify(payload, null, 2) + "\n");

  const s = result.summary;
  console.log(`${s.totalComponents} components, ${s.totalVariants} variants, ${s.instancesSkipped} instances skipped`);
  if (s.unmappedComponents.length) console.log(`No family rule matched: ${s.unmappedComponents.join(", ")}`);
  for (const w of result.validation.warnings) console.log(`warning: ${w}`);
  for (const e of result.validation.errors) console.error(`error: ${e}`);
  console.log(`Wrote ${output}`);
  return result.validation.valid ? 0 : 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  runCli(process.argv.slice(2), process.env).then((code) => process.exit(code));
}
