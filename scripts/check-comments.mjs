import { readFileSync } from 'node:fs';
import postcss from 'postcss';
import { CST, Lexer } from 'yaml';

const lineAt = (text, offset) => text.slice(0, offset).split('\n').length;

function quoteAwareHashComments(text, { tripleQuotes = false } = {}) {
  const comments = [];
  let quote = '';
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quote) {
      if (char === '\\' && quote[0] === '"') i++;
      else if (text.startsWith(quote, i)) {
        i += quote.length - 1;
        quote = '';
      }
    } else if (char === '\\') {
      i++;
    } else if (char === '"' || char === "'") {
      quote = tripleQuotes && text.startsWith(char.repeat(3), i) ? char.repeat(3) : char;
      i += quote.length - 1;
    } else if (char === '#' && (i === 0 || /\s/.test(text[i - 1]))) {
      const end = text.indexOf('\n', i);
      const stop = end === -1 ? text.length : end;
      comments.push({ offset: i, body: text.slice(i + 1, stop) });
      i = stop - 1;
    }
  }
  return comments.map(({ offset, body }) => ({ line: lineAt(text, offset), body }));
}

function lineStartHashComments(text) {
  return text
    .split('\n')
    .flatMap((line, index) =>
      line.startsWith('#') ? [{ line: index + 1, body: line.slice(1) }] : [],
    );
}

const notSourceText = new Set(['doc-mode', 'flow-error-end', 'scalar']);

function yamlComments(text) {
  const comments = [];
  let offset = 0;
  let blockScalar = 'none';
  for (const token of new Lexer().lex(text)) {
    const type = CST.tokenType(token);
    if (type === 'block-scalar-header') blockScalar = 'header';
    if (type === 'scalar' && blockScalar === 'header') blockScalar = 'body';
    if (notSourceText.has(type)) continue;
    if (blockScalar === 'body') {
      const startLine = lineAt(text, offset);
      for (const { line, body } of quoteAwareHashComments(token)) {
        comments.push({ line: startLine + line - 1, body });
      }
      blockScalar = 'none';
    } else if (type === 'comment') {
      comments.push({ line: lineAt(text, offset), body: token.slice(1) });
    }
    offset += token.length;
  }
  return comments;
}

function cssComments(text) {
  const comments = [];
  postcss.parse(text).walkComments((comment) => {
    comments.push({ line: comment.source.start.line, body: comment.toString().slice(2) });
  });
  return comments;
}

const hashTag = /^(!| external: | v\d+(\.\d+)*$)/;
const cssTag = /^ external: /;

const syntaxes = [
  { files: /\.ya?ml$/, comments: yamlComments, tag: hashTag },
  {
    files: /\.toml$/,
    comments: (text) => quoteAwareHashComments(text, { tripleQuotes: true }),
    tag: hashTag,
  },
  { files: /(\.(sh|conf)|(^|\/)Containerfile)$/, comments: quoteAwareHashComments, tag: hashTag },
  {
    files: /(^|\/)\.(gitignore|containerignore|editorconfig)$/,
    comments: lineStartHashComments,
    tag: hashTag,
  },
  { files: /\.css$/, comments: cssComments, tag: cssTag },
];

export function untaggedComments(path, text) {
  const syntax = syntaxes.find(({ files }) => files.test(path));
  if (!syntax) return [];
  return syntax.comments(text).filter(({ body }) => !syntax.tag.test(body));
}

if (import.meta.main) {
  const failures = process.argv
    .slice(2)
    .filter((path) => syntaxes.some(({ files }) => files.test(path)))
    .flatMap((path) =>
      untaggedComments(path, readFileSync(path, 'utf8')).map(({ line }) => `${path}:${line}`),
    );
  for (const failure of failures) console.error(failure);
  if (failures.length > 0) {
    console.error(
      'Delete these comments, or start them with "external: " if a dependency or platform forces them.',
    );
    process.exit(1);
  }
}
