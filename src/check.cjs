const fs = require('node:fs');
const path = require('node:path');

const shellLanguages = new Set(['', 'sh', 'bash', 'shell', 'zsh', 'console', 'terminal']);
const command = /^(?:\$\s+)?(?:npm[ \t]+ci[ \t]*&&[ \t]*)?npm[ \t]+run(?:-script)?[ \t]+([A-Za-z0-9_][A-Za-z0-9_.:@/-]*)(?=\s|$)/;

function findCommands(markdown) {
  const found = [];
  let fence = null;
  let inComment = false;

  function inspect(snippet, line) {
    const match = command.exec(snippet.trim());
    if (!match) return;
    const npmOptions = snippet.split(/\s--\s/)[0];
    // Optional and workspace/prefix commands need a different lookup context.
    if (/(?:^|\s)(?:--if-present|--workspaces?|--prefix|-w)(?=[=\s]|$)/.test(npmOptions)) return;
    found.push({ name: match[1], line });
  }

  for (const [index, original] of markdown.split(/\r?\n/).entries()) {
    if (fence) {
      const close = /^\s*([\x60~]+)\s*$/.exec(original);
      if (close && close[1][0] === fence.char && close[1].length >= fence.length &&
          [...close[1]].every(char => char === fence.char)) {
        fence = null;
      } else if (fence.shell) {
        inspect(original, index + 1);
      }
      continue;
    }

    let visible = '';
    let remainder = original;
    while (remainder) {
      const marker = inComment ? '-->' : '<!--';
      const at = remainder.indexOf(marker);
      if (!inComment) visible += at < 0 ? remainder : remainder.slice(0, at);
      if (at < 0) break;
      inComment = !inComment;
      remainder = remainder.slice(at + marker.length);
    }
    const open = /^\s*(\x60{3,}|~{3,})[ \t]*([^\s]*)[^\n]*$/.exec(visible);
    if (open) {
      fence = { char: open[1][0], length: open[1].length, shell: shellLanguages.has(open[2].toLowerCase()) };
      continue;
    }
    // Match code spans delimited by one backtick on the same line.
    for (const span of visible.matchAll(/(?<!\x60)\x60(?!\x60)([^\x60]+?)(?<!\x60)\x60(?!\x60)/g)) {
      inspect(span[1], index + 1);
    }
  }
  return found;
}

function inspectPackage(directory) {
  const readme = path.join(directory, 'README.md');
  const manifest = JSON.parse(fs.readFileSync(path.join(directory, 'package.json'), 'utf8').replace(/^\uFEFF/, ''));
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    throw new Error('package.json must contain an object');
  }
  const scripts = manifest.scripts === undefined ? {} : manifest.scripts;
  if (!scripts || typeof scripts !== 'object' || Array.isArray(scripts) ||
      Object.values(scripts).some(value => typeof value !== 'string')) {
    throw new Error('Expected package.json scripts to contain named strings');
  }
  const names = Object.keys(scripts).sort();
  const known = new Set(names);
  // npm supplies these commands even when omitted from the scripts object.
  known.add('env');
  if (fs.statSync(path.join(directory, 'server.js'), { throwIfNoEntry: false })?.isFile()) known.add('start');
  const commands = findCommands(fs.readFileSync(readme, 'utf8'));
  const missing = commands.filter(({ name }) => !known.has(name));
  return { readme, names, total: commands.length, missing };
}

function escapeData(value) {
  return value.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
}

function main(args) {
  if (args.length > 1) {
    console.error('Usage: node src/check.cjs [package-directory]');
    return 2;
  }
  try {
    const { readme, names, total, missing } = inspectPackage(path.resolve(args[0] || '.'));
    const file = path.relative(process.env.GITHUB_WORKSPACE || process.cwd(), readme).split(path.sep).join('/');
    const property = escapeData(file).replaceAll(':', '%3A').replaceAll(',', '%2C');
    for (const { name, line } of missing) {
      const message = 'Missing npm script "' + name + '". Declared scripts: ' + (names.map(n => JSON.stringify(n)).join(', ') || '(none)') + '.';
      if (process.env.GITHUB_ACTIONS === 'true') {
        console.log('::error file=' + property + ',line=' + line + ',title=First Run::' + escapeData(message));
      } else {
        console.error(file + ':' + line + ': ' + message);
      }
    }
    console.log('First Run checked ' + total + ' npm script reference(s). Missing: ' + missing.length + '.');
    return missing.length ? 1 : 0;
  } catch (error) {
    console.error('First Run could not read the project: ' + error.message);
    return 2;
  }
}

module.exports = { findCommands, inspectPackage };
if (require.main === module) process.exitCode = main(process.argv.slice(2));
