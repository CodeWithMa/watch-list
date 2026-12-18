import { expect, test } from 'bun:test';
import { untaggedComments } from './check-comments.mjs';

const lines = (path, text) => untaggedComments(path, text).map(({ line }) => line);

test.each([
  ['ci.yml', 'name: "Build #2"\nx: \'a #b\'\nrun: |\n  echo "#1" \'#2\'\n'],
  ['ci.yml', "name: Don't build\nx: 1\n"],
  ['bunfig.toml', 'a = "x #1"\nb = """\n# not a comment\n"""\n'],
  ['start-dev-env.sh', 'echo "it\'s #1" ${#arr} \\#x\n'],
  ['containers/nginx.conf', 'add_header X "a #b";\n'],
  ['src/styles.css', '@source "../templates/**/*.html";\na::before { content: "/*"; }\n'],
  ['.gitignore', 'foo#bar\n'],
])('quoted or literal delimiters in %s are not comments', (path, text) => {
  expect(lines(path, text)).toEqual([]);
});

test.each([
  ['ci.yml', '# untagged\na: 1 # untagged\nrun: |\n  echo "#" # untagged\n', [1, 2, 4]],
  ['ci.yml', "name: Don't build # untagged\n", [1]],
  ['bunfig.toml', 'a = "x" # untagged\n', [1]],
  ['start-dev-env.sh', "echo 'x' # untagged\n", [1]],
  ['containers/Containerfile', 'RUN true # untagged\n', [1]],
  ['src/styles.css', 'a {}\n/* untagged */\n', [2]],
  ['.editorconfig', '# untagged\n', [1]],
])('untagged comments in %s are reported by line', (path, text, expected) => {
  expect(lines(path, text)).toEqual(expected);
});

test.each([
  ['ci.yml', '#!/bin/sh\n# external: GitHub needs this\n- uses: a/b@0123 # v4.1.2\n'],
  ['bunfig.toml', '# external: bun reads this\n'],
  ['src/styles.css', '/* external: Tailwind needs this */\n'],
])('tagged comments in %s pass', (path, text) => {
  expect(lines(path, text)).toEqual([]);
});
