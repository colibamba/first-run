# First Run

Catch stale npm commands before a new contributor copies them from your README. First Run reads a README and its package manifest, finds documented script names and reports missing scripts at the corresponding Markdown line. It never runs the scripts it reads.

## Try it locally

Use Node.js 20 or newer. From the unpacked project folder, run:

```sh
node src/check.cjs example
```

The sample starts green with one documented script. To check this project's own README, run `npm run check`. Run the tests with `npm run test`. Neither requires installing dependencies.

## Make your first demo pull request

1. Put the **contents** of this folder at the root of a GitHub repository, including the hidden `.github/workflows` folder. Enable GitHub Actions if it is disabled for your repository.
2. On a new branch, edit `example/package.json`. Rename the script key `dev` to `start` and leave the example README as it is. Commit and open a pull request.
3. Open the **First Run** check. The demo step should flag `example/README.md` on line 6 and list `start` as the available script. You can reproduce the finding locally with the command above.
4. In the same branch, edit `example/README.md` so the command uses `start`. Commit again. The check should pass.

## Use it on another project

Run `node /path/to/first-run/src/check.cjs /path/to/project` locally. For a workflow in another repository, check out that project, then use the published action at its owner, repo and commit as shown below. Replace the placeholder before use. The optional `directory` selects a folder containing both input files.

```yaml
name: README check
on: [pull_request]
permissions:
  contents: read
jobs:
  docs:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v6
        with:
          persist-credentials: false
      - uses: YOUR-ACCOUNT/YOUR-REPOSITORY@YOUR-COMMIT-SHA
        with:
          directory: .
```

## What the first version checks

- One `README.md` and `package.json` pair per run, with commands assumed to run from that package. Use the action twice for two packages with their own READMEs.
- Simple `npm run` and `npm run-script` commands at the start of a shell example line or an inline code span. Shell examples may include a `$` prompt. Script arguments after the name are allowed.
- Backtick and tilde fences labelled `sh`, `bash`, `shell`, `zsh`, `terminal` or `console`, and unlabelled fences. Single-backtick inline spans must fit on one line.
- Other package managers, compound commands, quoted script names and changes of directory are outside the first version's scope. The check verifies script names only.
- Exit codes are 0 for a completed check with no findings, 1 for missing scripts, and 2 for unreadable or invalid input. The summary reports how many commands were recognised, including zero.

## First contribution

Try First Run against a README you maintain. If it misses a command or flags one that works, open an issue with the smallest Markdown example, the matching scripts object and the line you expect to be flagged. A good first feature is handling an install followed by a run on the same line. Add one passing and one failing example to `test/check.test.cjs` with your patch.

MIT licensed. The action uses GitHub's [composite action format](https://docs.github.com/en/actions/tutorials/create-actions/create-a-composite-action).
