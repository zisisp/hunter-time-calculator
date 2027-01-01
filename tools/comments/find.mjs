import { parse } from 'acorn';

const LINK = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/(pull\/\d+|actions\/runs\/\d+(\/job\/\d+)?)$/;
const FOR_TOOLS = /^(shellcheck (disable|source|shell)=\S+|eslint-(disable|enable)(-next-line|-line)?( [\w/,@ -]+)?|SPDX-License-Identifier: \S+)$/;
const QUOTED = String.raw`"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'`;

const matches = (source, pattern, opening) => [...source.matchAll(pattern)]
  .filter((m) => opening.test(m[0]))
  .map((m) => ({ at: m.index, text: m[0] }));

function inJavaScript(source) {
  const found = [];
  parse(source, {
    ecmaVersion: 'latest', sourceType: 'module', allowHashBang: true, allowReturnOutsideFunction: true,
    onComment: (block, text, start, end) => found.push({ at: start, text: source.slice(start, end) }),
  });
  return found.filter((c) => !c.text.startsWith('#!'));
}

const inStyles = (source) => matches(source, new RegExp(String.raw`${QUOTED}|url\([^)]*\)|/\*[\s\S]*?(?:\*/|$)`, 'g'), /^\/\*/);

const inRust = (source) => matches(source, /r(#*)"[\s\S]*?"\1|"(?:\\[\s\S]|[^"\\])*"|'(?:\\.[^']*|[^'\\])'|\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)/g, /^\/[/*]/);

function inMarkup(source) {
  const found = [];
  for (const m of source.matchAll(/<!--[\s\S]*?(?:-->|$)|<(script|style)\b([^>]*)>([\s\S]*?)<\/\1\s*>/gi)) {
    if (!m[1]) { found.push({ at: m.index, text: m[0] }); continue; }
    if (/\btype\s*=\s*["']?(?!module|text\/javascript)[\w/+-]*json/i.test(m[2])) continue;
    const start = m.index + m[0].indexOf('>') + 1;
    const inner = m[1].toLowerCase() === 'script' ? inJavaScript(m[3]) : inStyles(m[3]);
    found.push(...inner.map((c) => ({ at: start + c.at, text: c.text })));
  }
  return found;
}

function inShell(source) {
  const found = [];
  let quote = '', heredoc = null, at = 0;
  for (const line of source.split('\n')) {
    if (heredoc !== null) {
      if (line.trim() === heredoc) heredoc = null;
      at += line.length + 1;
      continue;
    }
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (quote) {
        if (c === '\\' && quote === '"') i++;
        else if (c === quote) quote = '';
      } else if (c === '\\') i++;
      else if (c === '"' || c === "'") quote = c;
      else if (c === '#' && (i === 0 || /[\s;&|()]/.test(line[i - 1]))) {
        if (!(at === 0 && line.startsWith('#!'))) found.push({ at: at + i, text: line.slice(i) });
        break;
      } else if (line.startsWith('<<', i) && line[i + 2] !== '<' && line[i - 1] !== '<') {
        heredoc = /^<<-?\s*(["']?)([A-Za-z_]\w*)\1/.exec(line.slice(i))?.[2] ?? null;
      }
    }
    at += line.length + 1;
  }
  return found;
}

const inPlainLine = (line) => matches(line, /(?<=^|[\s:,[{(=-])(?:"(?:\\.|[^"\\])*"|'(?:''|[^'])*')|(?<=^|\s)#.*/g, /^#/);

function inYaml(source) {
  const found = [], lines = source.split('\n');
  const indentOf = (line) => line.search(/\S/);
  let at = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    found.push(...inPlainLine(line).map((c) => ({ at: at + c.at, text: c.text })));
    at += line.length + 1;
    const block = /^(\s*(?:- +)*)([\w-]+):\s*[|>][-+\d]*\s*(#.*)?$/.exec(line);
    if (!block) continue;
    const start = at, body = [];
    while (i + 1 < lines.length && (indentOf(lines[i + 1]) < 0 || indentOf(lines[i + 1]) > block[1].length)) {
      body.push(lines[++i]);
      at += lines[i].length + 1;
    }
    if (block[2] === 'run') found.push(...inShell(body.join('\n')).map((c) => ({ at: start + c.at, text: c.text })));
  }
  return found;
}

function inToml(source) {
  const found = [];
  let at = 0;
  for (const line of source.split('\n')) {
    found.push(...inPlainLine(line).map((c) => ({ at: at + c.at, text: c.text })));
    at += line.length + 1;
  }
  return found;
}

const READERS = {
  js: inJavaScript, mjs: inJavaScript, cjs: inJavaScript, css: inStyles, rs: inRust,
  html: inMarkup, svg: inMarkup, sh: inShell, yml: inYaml, yaml: inYaml, toml: inToml,
};
const UNREADABLE = new Set(['ts', 'tsx', 'jsx', 'mts', 'cts', 'vue', 'svelte', 'scss', 'less', 'py', 'rb', 'go', 'php', 'java', 'kt', 'swift', 'c', 'cpp', 'h', 'sql', 'ps1', 'bat', 'cmd']);
const THIRD_PARTY = /^\.claude\/skills\/impeccable\/scripts\//;

const extensionOf = (path) => /\.(\w+)$/.exec(path)?.[1].toLowerCase() ?? '';
export const isCode = (path) => !THIRD_PARTY.test(path) && (extensionOf(path) in READERS || UNREADABLE.has(extensionOf(path)));

const contentOf = (text) => text.replace(/^(\/\/[/!]?|\/\*+!?|<!--|#+)/, '').replace(/(\*\/|-->)$/, '').trim();
const isAllowed = (text) => LINK.test(contentOf(text)) || FOR_TOOLS.test(contentOf(text));

export function findComments(path, source) {
  const read = READERS[extensionOf(path)];
  if (!read) throw new Error(`the check cannot read .${extensionOf(path)} files yet; add a reader in tools/comments/find.mjs`);
  return read(source)
    .filter((c) => !isAllowed(c.text))
    .map((c) => ({ line: source.slice(0, c.at).split('\n').length, text: c.text }));
}

export function addedComments(before, after) {
  const known = new Map();
  for (const c of before) known.set(c.text, (known.get(c.text) ?? 0) + 1);
  return after.filter((c) => {
    const left = known.get(c.text) ?? 0;
    known.set(c.text, left - 1);
    return left <= 0;
  });
}
