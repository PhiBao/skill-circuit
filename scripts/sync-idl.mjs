#!/usr/bin/env node

import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE = join(ROOT, "target", "idl", "skill_circuit.json");
const DESTINATION = join(
  ROOT,
  "src",
  "lib",
  "chain",
  "idl",
  "skill_circuit.json",
);
const EXPECTED_PROGRAM_ID = "5oncRto5NmbaBswisNyFJhjjUjVCXtbB3nNzAtkBdtnA";
const REQUIRED_INSTRUCTIONS = [
  "initialize_config",
  "create_cup",
  "request_course_seed",
  "delegate_run",
  "finalize_run",
  "settle_run",
];

function fail(message) {
  console.error(`sync-idl: ${message}`);
  process.exitCode = 1;
}

async function main() {
  let sourceText;
  try {
    sourceText = await readFile(SOURCE, "utf8");
  } catch (error) {
    fail(`missing ${SOURCE}; run \`anchor build\` first (${error.message})`);
    return;
  }

  let idl;
  try {
    idl = JSON.parse(sourceText);
  } catch (error) {
    fail(`invalid JSON in ${SOURCE}: ${error.message}`);
    return;
  }

  if (idl.address !== EXPECTED_PROGRAM_ID) {
    fail(
      `IDL address ${idl.address ?? "(missing)"} does not match deployed program ${EXPECTED_PROGRAM_ID}`,
    );
    return;
  }
  if (!Array.isArray(idl.instructions) || idl.instructions.length === 0) {
    fail("IDL contains no instructions");
    return;
  }

  const names = new Set(idl.instructions.map((instruction) => instruction.name));
  const missing = REQUIRED_INSTRUCTIONS.filter((name) => !names.has(name));
  if (missing.length > 0) {
    fail(`IDL is missing required instructions: ${missing.join(", ")}`);
    return;
  }

  const discriminators = new Set();
  for (const instruction of idl.instructions) {
    const discriminator = JSON.stringify(instruction.discriminator);
    if (discriminators.has(discriminator)) {
      fail(`duplicate instruction discriminator for ${instruction.name}`);
      return;
    }
    discriminators.add(discriminator);
  }

  await mkdir(dirname(DESTINATION), { recursive: true });
  await writeFile(DESTINATION, sourceText, "utf8");

  const digest = createHash("sha256").update(sourceText).digest("hex");
  console.log(
    JSON.stringify(
      {
        status: "synced",
        source: "target/idl/skill_circuit.json",
        destination: "src/lib/chain/idl/skill_circuit.json",
        address: idl.address,
        instructions: idl.instructions.length,
        sha256: digest,
      },
      null,
      2,
    ),
  );
}

await main();
