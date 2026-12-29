#!/usr/bin/env node
/**
 * Automated UI Design-Token & Cozy Aesthetic Quality Gate (`docs/design-tokens.json`).
 *
 * Enforces `moodboard-to-design-tokens` & `cozy-art-direction` across `src/ui/`:
 *   - Validates `docs/design-tokens.json` schema integrity
 *   - Detects raw hardcoded hex literals (`#RRGGBB`) in `src/ui/*.tsx`
 *   - Detects pure black (`#000`, `bg-black`, `text-black`, `rgba(0, 0, 0, ...)`)
 *   - Detects generic un-themed Tailwind palettes (`slate-*`, `gray-*`, `blue-*`, `indigo-*`, etc.)
 *   - Detects heavy Android WebView backdrop blurs (`backdrop-blur-lg` .. `3xl`)
 *
 * Usage:
 *   npm run check:ui-tokens                                 # Full report (baseline mode)
 *   npm run check:ui-tokens -- --strict                     # Fail non-zero on any violation
 *   npm run check:ui-tokens -- --strict --file src/ui/Foo.tsx  # Strict gate on edited file(s)
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const UI_DIR = path.join(ROOT_DIR, 'src', 'ui');
const TOKENS_PATH = path.join(ROOT_DIR, 'docs', 'design-tokens.json');

function parseArgs(argv) {
  let strict = false;
  const files = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--strict') {
      strict = true;
    } else if (arg === '--file' && argv[i + 1]) {
      files.push(path.resolve(ROOT_DIR, argv[i + 1]));
      i += 1;
    }
  }
  return { strict, files };
}

function collectTsxFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTsxFiles(fullPath));
    } else if (entry.isFile() && entry.name.endsWith('.tsx')) {
      results.push(fullPath);
    }
  }
  return results.sort();
}

function stripBlockAndLineComments(source) {
  let out = '';
  let i = 0;
  const n = source.length;
  let quote = null;

  while (i < n) {
    const ch = source[i];
    const next = source[i + 1];

    if (quote) {
      out += ch;
      if (ch === '\\' && i + 1 < n) {
        out += source[i + 1];
        i += 2;
        continue;
      }
      if (ch === quote) quote = null;
      i += 1;
      continue;
    }

    if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch;
      out += ch;
      i += 1;
      continue;
    }

    if (ch === '/' && next === '/') {
      while (i < n && source[i] !== '\n') i += 1;
      continue;
    }

    if (ch === '/' && next === '*') {
      i += 2;
      while (i < n && !(source[i] === '*' && source[i + 1] === '/')) {
        if (source[i] === '\n') out += '\n';
        i += 1;
      }
      i += 2;
      continue;
    }

    out += ch;
    i += 1;
  }

  return out;
}

function lineNumberAt(text, index) {
  let line = 1;
  for (let i = 0; i < index; i += 1) {
    if (text[i] === '\n') line += 1;
  }
  return line;
}

// 1. Validate docs/design-tokens.json
if (!fs.existsSync(TOKENS_PATH)) {
  console.error(`ERROR: Missing locked token file: ${TOKENS_PATH}`);
  process.exit(1);
}

let tokens;
try {
  tokens = JSON.parse(fs.readFileSync(TOKENS_PATH, 'utf8'));
} catch (err) {
  console.error(`ERROR: Invalid JSON in docs/design-tokens.json: ${err.message}`);
  process.exit(1);
}

for (const key of [
  'meta',
  'colors',
  'typography',
  'surfaces',
  'shadows',
  'layout',
  'motion',
  'qualityGateForbidden',
]) {
  if (!(key in tokens)) {
    console.error(`ERROR: docs/design-tokens.json missing required section "${key}"`);
    process.exit(1);
  }
}

const forbiddenPalettes = tokens.qualityGateForbidden.forbiddenTailwindPalettes ?? [
  'slate',
  'gray',
  'zinc',
  'neutral',
  'blue',
  'indigo',
  'violet',
  'purple',
];
const forbiddenBlurs = tokens.qualityGateForbidden.forbiddenBlurClasses ?? [
  'backdrop-blur-lg',
  'backdrop-blur-xl',
  'backdrop-blur-2xl',
  'backdrop-blur-3xl',
];

const { strict, files } = parseArgs(process.argv.slice(2));
const targetFiles = files.length > 0 ? files : collectTsxFiles(UI_DIR);

const RULES = [
  {
    id: 'pure-black',
    severity: 'error',
    regex: /\b(?:bg|text|border|ring|shadow|from|via|to)-black(?:\/\d+)?\b|rgba?\(\s*0\s*,\s*0\s*,\s*0\b|#000000\b|#000\b/g,
    describe: (m) => `Pure black "${m}" — use warm espresso tokens (--nb-walnut-deep / --nb-scrim-*) instead.`,
  },
  {
    id: 'generic-palette',
    severity: 'error',
    regex: new RegExp(
      `\\b(?:bg|text|border|ring|from|via|to|accent|fill|stroke)-(?:${forbiddenPalettes.join('|')})-\\d{2,3}(?:\\/\\d+)?\\b`,
      'g',
    ),
    describe: (m) => `Generic Tailwind palette "${m}" — breaks Cozy Renovation Notebook Art Bible.`,
  },
  {
    id: 'heavy-webview-blur',
    severity: 'error',
    regex: new RegExp(`\\b(?:${forbiddenBlurs.join('|')})\\b`, 'g'),
    describe: (m) => `Heavy blur "${m}" exceeds Android WebView GPU budget (max 4px / backdrop-blur-xs).`,
  },
  {
    id: 'hardcoded-hex',
    severity: 'error',
    regex: /#[0-9a-fA-F]{6}(?:[0-9a-fA-F]{2})?\b|#[0-9a-fA-F]{3}\b/g,
    describe: (m) => `Hardcoded hex "${m}" — reference var(--nb-*) or .nb-* from docs/design-tokens.json.`,
  },
];

const findings = [];
const perFileCounts = new Map();

for (const filePath of targetFiles) {
  if (!fs.existsSync(filePath)) {
    console.error(`ERROR: Target file not found: ${filePath}`);
    process.exit(1);
  }
  const rel = path.relative(ROOT_DIR, filePath).replace(/\\/g, '/');
  const raw = fs.readFileSync(filePath, 'utf8');
  const clean = stripBlockAndLineComments(raw);
  let fileCount = 0;

  for (const rule of RULES) {
    rule.regex.lastIndex = 0;
    let match;
    while ((match = rule.regex.exec(clean)) !== null) {
      // Avoid double-counting #000/#000000 already reported by pure-black
      if (
        rule.id === 'hardcoded-hex' &&
        (match[0].toLowerCase() === '#000' || match[0].toLowerCase() === '#000000')
      ) {
        continue;
      }
      fileCount += 1;
      findings.push({
        file: rel,
        line: lineNumberAt(clean, match.index),
        rule: rule.id,
        message: rule.describe(match[0]),
      });
    }
  }
  if (fileCount > 0) {
    perFileCounts.set(rel, fileCount);
  }
}

const byRule = new Map();
for (const f of findings) {
  byRule.set(f.rule, (byRule.get(f.rule) ?? 0) + 1);
}

console.log(
  `check:ui-tokens scanned ${targetFiles.length} UI file(s) against docs/design-tokens.json (v${tokens.meta.version}).`,
);

if (findings.length === 0) {
  console.log('check:ui-tokens PASSED: 0 token drift violations.');
  process.exit(0);
}

console.log(
  `Found ${findings.length} finding(s): ` +
    [...byRule.entries()].map(([k, v]) => `${k}=${v}`).join(', '),
);

console.log('\nPer-file breakdown:');
for (const [file, count] of [...perFileCounts.entries()].sort((a, b) => b[1] - a[1])) {
  console.log(`  ${String(count).padStart(3)}  ${file}`);
}

const previewLimit = strict ? 40 : 12;
console.log(`\nFirst ${Math.min(previewLimit, findings.length)} detail(s):`);
for (const f of findings.slice(0, previewLimit)) {
  console.log(`  ${f.file}:${f.line} [${f.rule}] ${f.message}`);
}
if (findings.length > previewLimit) {
  console.log(`  ... and ${findings.length - previewLimit} more.`);
}

if (strict) {
  console.error('\ncheck:ui-tokens FAILED in --strict mode.');
  process.exit(1);
}

console.log(
  '\nNote: Running in baseline report mode. Pass `--strict` (and `--file <path>`) to enforce 0 violations on edited UI files.',
);
process.exit(0);
