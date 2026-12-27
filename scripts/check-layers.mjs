#!/usr/bin/env node
/**
 * Automated architectural boundary & hygiene checker enforcing AGENTS.md rules:
 *   - Section 1: Pure Core Law & unidirectional layer imports
 *   - Section 5: No @ts-ignore / @ts-expect-error / explicit `any` escapes
 *
 * Run via: `npm run check:layers`
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const SRC_DIR = path.join(ROOT_DIR, 'src');

const KNOWN_LAYERS = new Set([
  'core',
  'content',
  'renderer',
  'ui',
  'platform',
  'store',
]);

const FORBIDDEN_CORE_GLOBALS = [
  'window',
  'document',
  'navigator',
  'localStorage',
  'sessionStorage',
  'HTMLCanvasElement',
  'OffscreenCanvas',
  'requestAnimationFrame',
  'performance',
];

const THREE_PACKAGES = new Set([
  'three',
  'three-stdlib',
  '@react-three/fiber',
  '@react-three/drei',
]);

const REACT_PACKAGES = new Set(['react', 'react-dom']);

function collectSourceFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectSourceFiles(fullPath));
    } else if (
      entry.isFile() &&
      (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx'))
    ) {
      results.push(fullPath);
    }
  }
  return results.sort();
}

function getLayerForFile(filePath) {
  const rel = path.relative(SRC_DIR, filePath).replace(/\\/g, '/');
  if (rel.startsWith('..')) return 'external';
  const top = rel.split('/')[0];
  return KNOWN_LAYERS.has(top) ? top : 'root';
}

/**
 * Strips // and /* comments while preserving line breaks so line numbers stay accurate.
 * Respects single-, double-, and backtick-quoted strings so URLs like 'https://...' survive.
 */
function stripCommentsPreserveLines(source) {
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
      if (ch === quote) {
        quote = null;
      }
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
      while (i < n && source[i] !== '\n') {
        i += 1;
      }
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

/**
 * Replaces string literal contents with spaces (preserving line breaks)
 * so identifier checks don't match text inside string literals like `'window'`.
 */
function blankStringLiteralsPreserveLines(codeWithoutComments) {
  let out = '';
  let i = 0;
  const n = codeWithoutComments.length;
  let quote = null;

  while (i < n) {
    const ch = codeWithoutComments[i];
    if (quote) {
      if (ch === '\\' && i + 1 < n) {
        out += codeWithoutComments[i + 1] === '\n' ? '\n' : '  ';
        i += 2;
        continue;
      }
      if (ch === quote) {
        quote = null;
        out += ch;
      } else {
        out += ch === '\n' ? '\n' : ' ';
      }
      i += 1;
      continue;
    }

    if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch;
      out += ch;
      i += 1;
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

function getPackageRoot(specifier) {
  if (specifier.startsWith('@')) {
    const [scope, name] = specifier.split('/');
    return name ? `${scope}/${name}` : specifier;
  }
  return specifier.split('/')[0];
}

function extractModuleSpecifiers(codeWithoutComments) {
  const matches = [];
  const patterns = [
    /\b(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/g,
    /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
    /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
  ];

  for (const regex of patterns) {
    let m;
    while ((m = regex.exec(codeWithoutComments)) !== null) {
      matches.push({
        specifier: m[1],
        line: lineNumberAt(codeWithoutComments, m.index),
      });
    }
  }
  return matches;
}

function isThreePackage(pkg) {
  return (
    THREE_PACKAGES.has(pkg) ||
    pkg.startsWith('@react-three/')
  );
}

const files = collectSourceFiles(SRC_DIR);
const violations = [];
const layerCounts = new Map();

for (const filePath of files) {
  const relPath = path.relative(ROOT_DIR, filePath).replace(/\\/g, '/');
  const layer = getLayerForFile(filePath);
  layerCounts.set(layer, (layerCounts.get(layer) ?? 0) + 1);

  const raw = fs.readFileSync(filePath, 'utf8');

  // 1. Check @ts-ignore / @ts-expect-error in raw source (including comments)
  const tsSuppressRegex = /@ts-(?:ignore|expect-error)\b/g;
  let tsMatch;
  while ((tsMatch = tsSuppressRegex.exec(raw)) !== null) {
    violations.push({
      file: relPath,
      line: lineNumberAt(raw, tsMatch.index),
      rule: 'ts-strictness',
      message: `Forbidden directive "${tsMatch[0]}" (AGENTS.md §5).`,
    });
  }

  const noComments = stripCommentsPreserveLines(raw);
  const noStrings = blankStringLiteralsPreserveLines(noComments);

  // 2. Check explicit `any` escapes in TypeScript code
  const anyRegex = /(?:(?::|\bas)\s+any\b|<any>)/g;
  let anyMatch;
  while ((anyMatch = anyRegex.exec(noStrings)) !== null) {
    violations.push({
      file: relPath,
      line: lineNumberAt(noStrings, anyMatch.index),
      rule: 'no-explicit-any',
      message: `Forbidden explicit \`any\` escape "${anyMatch[0].trim()}" (AGENTS.md §5).`,
    });
  }

  // 3. Check imports / re-exports against layer rules
  const specifiers = extractModuleSpecifiers(noComments);
  for (const { specifier, line } of specifiers) {
    const isRelative = specifier.startsWith('.');
    if (isRelative) {
      const resolved = path.resolve(path.dirname(filePath), specifier);
      const targetLayer = getLayerForFile(resolved);

      if (layer === 'core' && targetLayer !== 'core') {
        violations.push({
          file: relPath,
          line,
          rule: 'core-isolation',
          message: `src/core/ may only import from src/core/ (found "${specifier}" -> ${targetLayer}).`,
        });
      } else if (
        layer === 'content' &&
        targetLayer !== 'core' &&
        targetLayer !== 'content'
      ) {
        violations.push({
          file: relPath,
          line,
          rule: 'content-isolation',
          message: `src/content/ may only import from src/core/ and src/content/ (found "${specifier}" -> ${targetLayer}).`,
        });
      } else if (layer === 'renderer' && targetLayer === 'ui') {
        violations.push({
          file: relPath,
          line,
          rule: 'renderer-no-ui',
          message: `src/renderer/ must not import from src/ui/ (found "${specifier}").`,
        });
      } else if (layer === 'ui' && targetLayer === 'renderer') {
        violations.push({
          file: relPath,
          line,
          rule: 'ui-no-renderer',
          message: `src/ui/ must not import from src/renderer/ (found "${specifier}").`,
        });
      } else if (
        layer === 'platform' &&
        (targetLayer === 'renderer' || targetLayer === 'ui')
      ) {
        violations.push({
          file: relPath,
          line,
          rule: 'platform-boundary',
          message: `src/platform/ must not import from src/${targetLayer}/ (found "${specifier}").`,
        });
      } else if (
        layer === 'store' &&
        (targetLayer === 'renderer' || targetLayer === 'ui')
      ) {
        violations.push({
          file: relPath,
          line,
          rule: 'store-boundary',
          message: `src/store/ must not import from src/${targetLayer}/ (found "${specifier}").`,
        });
      }
      continue;
    }

    // External package import rules
    const pkg = getPackageRoot(specifier);

    if (layer === 'core') {
      if (pkg !== 'zod') {
        violations.push({
          file: relPath,
          line,
          rule: 'core-pure-deps',
          message: `src/core/ may only depend on "zod" (found external import "${specifier}").`,
        });
      }
    } else if (layer === 'content') {
      violations.push({
        file: relPath,
        line,
        rule: 'content-pure-deps',
        message: `src/content/ must not import external packages (found "${specifier}").`,
      });
    } else if (layer === 'ui') {
      if (isThreePackage(pkg)) {
        violations.push({
          file: relPath,
          line,
          rule: 'ui-no-three',
          message: `src/ui/ must not import Three.js or @react-three/* (found "${specifier}").`,
        });
      }
    } else if (layer === 'platform') {
      if (isThreePackage(pkg) || REACT_PACKAGES.has(pkg)) {
        violations.push({
          file: relPath,
          line,
          rule: 'platform-no-ui-3d',
          message: `src/platform/ must not import React or Three.js (found "${specifier}").`,
        });
      }
    } else if (layer === 'store') {
      if (isThreePackage(pkg)) {
        violations.push({
          file: relPath,
          line,
          rule: 'store-no-three',
          message: `src/store/ must not import Three.js or @react-three/* (found "${specifier}").`,
        });
      }
    }
  }

  // 4. Pure Core global & determinism checks
  if (layer === 'core') {
    const globalRegex = new RegExp(
      `(?<![.\\w$])(${FORBIDDEN_CORE_GLOBALS.join('|')})\\b(?!\\s*:)`,
      'g',
    );
    let gMatch;
    while ((gMatch = globalRegex.exec(noStrings)) !== null) {
      violations.push({
        file: relPath,
        line: lineNumberAt(noStrings, gMatch.index),
        rule: 'core-no-browser-globals',
        message: `Forbidden browser/DOM/WebGL global "${gMatch[1]}" inside src/core/ (AGENTS.md §1).`,
      });
    }

    const nondetRegex = /\b(Math\.random|Date\.now)\s*\(/g;
    let ndMatch;
    while ((ndMatch = nondetRegex.exec(noStrings)) !== null) {
      violations.push({
        file: relPath,
        line: lineNumberAt(noStrings, ndMatch.index),
        rule: 'core-determinism',
        message: `Forbidden nondeterministic call "${ndMatch[1]}()" inside src/core/ (AGENTS.md §1).`,
      });
    }
  }
}

if (violations.length > 0) {
  console.error(
    `\ncheck:layers FAILED with ${violations.length} violation(s):\n`,
  );
  for (const v of violations) {
    console.error(`  ${v.file}:${v.line} [${v.rule}] ${v.message}`);
  }
  console.error('');
  process.exit(1);
}

const summary = [...layerCounts.entries()]
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([k, count]) => `${k}:${count}`)
  .join(', ');
console.log(
  `check:layers passed: ${files.length} files verified (${summary}) — 0 violations.`,
);
