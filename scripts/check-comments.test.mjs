import { expect, test } from 'bun:test';
import { untaggedComments } from './check-comments.mjs';

const lines = async (path, text) => (await untaggedComments(path, text)).map(({ line }) => line);

test.each([
  ['ci.yml', 'name: "Build #2"\nx: \'a #b\'\nrun: |\n  echo "#1" \'#2\' ${{ github.ref }}\n'],
  ['ci.yml', "name: Don't build\nx: 1\n"],
  ['ci.yml', 'path: |\n  dist/ #1\n'],
  ['bunfig.toml', 'a = "x #1"\nb = """\n# not a comment\n"""\n'],
  ['bunfig.toml', 'a = """hello""""\nb = "CI #1"\n'],
  ['start-dev-env.sh', 'echo "it\'s #1" ${#arr} \\#x $((16#ff))\n'],
  ['containers/nginx.conf', 'add_header X "a #b";\n'],
  ['src/styles.css', '@source "../templates/**/*.html";\na::before { content: "/*"; }\n'],
  ['.gitignore', 'foo#bar\n  #baz\n'],
])('quoted or literal delimiters in %s are not comments', async (path, text) => {
  expect(await lines(path, text)).toEqual([]);
});

test.each([
  ['ci.yml', '# untagged\na: 1 # untagged\nrun: |\n  echo "#" # untagged\n', [1, 2, 4]],
  ['ci.yml', "name: Don't build # untagged\n", [1]],
  ['ci.yml', 'run: |\n  version="$(\n    # untagged\n    git describe\n  )"\n', [3]],
  ['bunfig.toml', 'a = "x" # untagged\n', [1]],
  ['bunfig.toml', 'a = """hello""""\nb = 1 # untagged\n', [2]],
  ['start-dev-env.sh', "echo 'x' # untagged\n", [1]],
  ['start-dev-env.sh', "cat <<'EOF'\nIt's ready\nEOF\n# untagged\n", [4]],
  ['containers/Containerfile', 'RUN true # untagged\n', [1]],
  ['containers/nginx.conf', 'listen 80; # untagged\n', [1]],
  ['src/styles.css', 'a {}\n/* untagged */\n', [2]],
  ['src/styles.css', 'a { color: red /* untagged */; }\n@media screen /* untagged */ {}\n', [1, 2]],
  ['.editorconfig', '# untagged\n[*]\n  # untagged\n', [1, 3]],
])('untagged comments in %s are reported by line', async (path, text, expected) => {
  expect(await lines(path, text)).toEqual(expected);
});

test.each([
  ['ci.yml', '#!/bin/sh\n# external: GitHub needs this\n- uses: a/b@0123 # v4.1.2\n'],
  ['bunfig.toml', '# external: bun reads this\n'],
  ['src/styles.css', '/* external: Tailwind needs this */\n'],
])('tagged comments in %s pass', async (path, text) => {
  expect(await lines(path, text)).toEqual([]);
});
