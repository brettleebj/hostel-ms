#!/usr/bin/env node

import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

function usage() {
  console.log(`
Usage:
  node scripts/parse-students-from-text.js input.txt [output.json]

Input format:
  One student per line with roll number, name, and optional program.
  Example:
  230160  Riya Sharma  B.Tech CSE
  230161  Arjun Rao  MBA
`);
}

function toStudent(line) {
  const normalized = line.replace(/\s+/g, ' ').trim();
  const match = normalized.match(/^(\d{4,})\s+(.+?)(?:\s{2,}|\s+-\s+|\s*,\s*|\s+)([A-Za-z].+)?$/);

  if (!match) {
    return null;
  }

  const [, rollNo, rawName, rawProgram] = match;
  const name = rawName.trim();
  const program = (rawProgram || '').trim();

  if (!name) {
    return null;
  }

  return {
    rollNo,
    name,
    program,
    email: `${rollNo}@hostel.com`,
    password: rollNo,
    role: 'student'
  };
}

async function main() {
  const inputPath = process.argv[2];
  const outputPath = process.argv[3] || 'data/students.generated.json';

  if (!inputPath) {
    usage();
    process.exit(1);
  }

  const raw = await fs.readFile(path.resolve(process.cwd(), inputPath), 'utf8');
  const students = raw
    .split(/\r?\n/)
    .map(toStudent)
    .filter(Boolean);

  if (!students.length) {
    throw new Error('No student rows were parsed. Clean the extracted text and try again.');
  }

  await fs.writeFile(
    path.resolve(process.cwd(), outputPath),
    `${JSON.stringify(students, null, 2)}\n`,
    'utf8'
  );

  console.log(`Parsed ${students.length} students into ${outputPath}`);
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
