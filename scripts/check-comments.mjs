import { readFileSync } from 'node:fs';
import Input from 'postcss/lib/input';
import tokenize from 'postcss/lib/tokenize';
import { parse as parseShell } from 'sh-syntax';
import { parseTOML } from 'toml-eslint-parser';
import { CST, Lexer } from 'yaml';

const lineAt = (text, offset) => text.slice(0, offset).split('\n').length;

async function shellComments(text) {
  const masked = text.replace(/\$\{\{[\s\S]*?\}\}/g, (expression) =>
    expression.replace(/[^\n]/g, '_'),
  );
  const comments = [];
  const visit = (node) => {
    if (Array.isArray(node)) node.forEach(visit);
    else if (node && typeof node === 'object') {
      if (node.type === 'Comment') comments.push({ line: node.hash.line, body: node.text });
      Object.values(node).forEach(visit);
    }
  };
  visit(await parseShell(masked));
  return comments;
}

function nginxComments(text) {
  const comments = [];
  let quote = '';
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quote) {
      if (char === '\\') i++;
      else if (char === quote) quote = '';
    } else if (char === '\\') {
      i++;
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === '#') {
      const end = text.indexOf('\n', i);
      const stop = end === -1 ? text.length : end;
      comments.push({ line: lineAt(text, i), body: text.slice(i + 1, stop) });
      i = stop - 1;
    }
  }
  return comments;
}

function lineStartHashComments(text) {
  return text
    .split('\n')
    .flatMap((line, index) =>
      line.startsWith('#') ? [{ line: index + 1, body: line.slice(1) }] : [],
    );
}

const notSourceText = new Set(['doc-mode', 'flow-error-end', 'scalar']);

async function yamlComments(text) {
  const comments = [];
  let offset = 0;
  let key = '';
  let blockScalar = 'none';
  for (const token of new Lexer().lex(text)) {
    const type = CST.tokenType(token);
    if (type === 'block-scalar-header') blockScalar = key === 'run' ? 'shell-header' : 'header';
    if (type === 'scalar' && blockScalar === 'shell-header') blockScalar = 'shell';
    if (type === 'scalar' && blockScalar === 'header') blockScalar = 'literal';
    if (notSourceText.has(type)) continue;
    if (blockScalar === 'shell') {
      const startLine = lineAt(text, offset);
      for (const { line, body } of await shellComments(token)) {
        comments.push({ line: startLine + line - 1, body });
      }
    } else if (type === 'comment') {
      comments.push({ line: lineAt(text, offset), body: token.slice(1) });
    }
    if (blockScalar === 'shell' || blockScalar === 'literal') blockScalar = 'none';
    if (type === null) key = token;
    offset += token.length;
  }
  return comments;
}

function tomlComments(text) {
  return parseTOML(text).comments.map(({ loc, value }) => ({ line: loc.start.line, body: value }));
}

function cssComments(text) {
  const comments = [];
  const tokens = tokenize(new Input(text));
  while (!tokens.endOfFile()) {
    const [type, content, start] = tokens.nextToken();
    if (type === 'comment') comments.push({ line: lineAt(text, start), body: content.slice(2) });
  }
  return comments;
}

const hashTag = /^(!| external: | v\d+(\.\d+)*$)/;
const cssTag = /^ external: /;

const syntaxes = [
  { files: /\.ya?ml$/, comments: yamlComments, tag: hashTag },
  { files: /\.toml$/, comments: tomlComments, tag: hashTag },
  { files: /(\.sh|(^|\/)Containerfile)$/, comments: shellComments, tag: hashTag },
  { files: /\.conf$/, comments: nginxComments, tag: hashTag },
  { files: /(^|\/)\.(gitignore|containerignore)$/, comments: lineStartHashComments, tag: hashTag },
  {
    files: /(^|\/)\.editorconfig$/,
    comments: (text) => lineStartHashComments(text.replace(/^[ \t]+/gm, '')),
    tag: hashTag,
  },
  { files: /\.css$/, comments: cssComments, tag: cssTag },
];

export async function untaggedComments(path, text) {
  const syntax = syntaxes.find(({ files }) => files.test(path));
  if (!syntax) return [];
  return (await syntax.comments(text)).filter(({ body }) => !syntax.tag.test(body));
}

if (import.meta.main) {
  const paths = process.argv
    .slice(2)
    .filter((path) => syntaxes.some(({ files }) => files.test(path)));
  const failures = [];
  for (const path of paths) {
    for (const { line } of await untaggedComments(path, readFileSync(path, 'utf8'))) {
      failures.push(`${path}:${line}`);
    }
  }
  for (const failure of failures) console.error(failure);
  if (failures.length > 0) {
    console.error(
      'Delete these comments, or start them with "external: " if a dependency or platform forces them.',
    );
    process.exit(1);
  }
}
