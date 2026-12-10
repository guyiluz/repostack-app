# Dev, deploy and the data branch

Three branches matter besides your code branch (`main`): `data` holds the
rows, `gh-pages` holds the published site, and the local-only `dev-data`
holds the rows you try things with in `repostack dev`. Run every command from the
app's folder, the one that holds `app/repostack.config.js`. Each command
prints `Error:` and `Fix:` lines and exits 1 when it fails;
`node repostack.mjs <command> --help` shows its details.

| Command | What it does |
|---|---|
| `node repostack.mjs dev [--port 5173] [--as <login>] [--role <role>]` | Serves `app/` on `http://127.0.0.1:5173/` with try-out data on the local `dev-data` branch |
| `node repostack.mjs init-data` | Creates the local `data` branch with its workflows |
| `node repostack.mjs functions sync` | Writes the Actions workflows for `functions/` |
| `node repostack.mjs deploy` | Publishes `app/` to the `gh-pages` branch of `origin` |
| `node repostack.mjs rollback` | Publishes the previous deploy again |
| `node repostack.mjs validate [--branch dev-data]` | Checks every row on the local `data` branch, or on `dev-data` |

`node repostack.mjs functions run <name>` and `validate --revert` exist for the
generated workflows; they only work inside GitHub Actions.

## The `data` branch

It holds `data/<collection>/<id>.json` plus the workflows in
`.github/workflows/` that run on pushes to it. It is an ordinary git
branch: the app writes to it through the GitHub API, and you can fetch,
read, edit and push it with git.

```sh
node repostack.mjs init-data
git push origin data
git fetch origin data:data
git log --oneline data -- data/points/
git show data:data/points/01JE2Y7N5Q8R3S4T5V6W7X8Y9Z.json
```

`init-data` creates the branch locally, as a new root commit holding the
workflows, and does nothing if it already exists. It and `functions sync`
refuse to run when the app folder is not the root of its git repository:
the generated workflows run `node repostack.mjs` from the root. The app on GitHub fails
with `branch "data" was not found` until you push the branch.
If `origin` already has a `data` branch, do not run `init-data`; run
`git fetch origin data:data` instead, or the two branches diverge and
the push is rejected.

RepoStack commits to local branches without checking them out, so
`functions sync` refuses to run while `data` is checked out anywhere in
the repo, and `dev` refuses while `dev-data` is. `validate` only reads: it checks `data` out in a
temporary folder of its own and runs either way. To edit rows by hand,
use a separate worktree and remove it when done:
`git worktree add ../my-app-data data`, edit, commit,
`git worktree remove ../my-app-data`. Every file you write must follow
the rules in [data.md](data.md), "Rows written by hand".

## Dev

`node repostack.mjs dev` serves `app/`, `/repostack.js` and a
`/repostack-site.json` that puts the client in dev mode. Only this
machine can connect. Reads and writes are commits on the local
`dev-data` branch; nothing goes to GitHub and no token is needed. Your
checkout is not touched. Stop it with Ctrl+C. It prints its address on
the first line; `--port 0` picks a free port.

- The first start copies `data` to `dev-data`. Nothing pushes
  `dev-data`, so rows you try things with never reach the live app.
- Start over from the real rows:
  `git fetch origin data:data && git branch -f dev-data data`.
- You are signed in as your GitHub account from `gh api user`, and its
  login becomes `createdBy` on the rows you create. Without `gh` it falls
  back to `git config user.name` with a warning. Fix: `gh auth login`.
- `--as <login>` signs in as someone else, to try the app as them.
  Run a second server with `--port 0 --as <login>` next to your own;
  both use `dev-data`.
- Your role is `admin`, as the repo owner; with `--as` it is `write`.
  `--role <role>` sets it to `read`, `triage`, `write`, `maintain` or
  `admin`, to try the collection rules as that role
  ([data.md](data.md), "Who can change a row"):
  `node repostack.mjs dev --port 0 --as omer --role maintain`.
- Functions do not run in dev.

### The dev bridge

The page talks to `repostack dev` through `POST /__repostack/<operation>`
with a JSON body. You can call it with `curl` to check data without a
browser:

| Operation | Body | Answer |
|---|---|---|
| `whoami` | `{}` | `{ "login", "name", "avatarUrl", "role" }` |
| `head` | `{}` | the commit id of `dev-data`, as a JSON string |
| `readDir` | `{ "dir": "data/<collection>" }` | `{ "head", "files": { "<path>": "<content>" } }` |
| `readFile` | `{ "path": "data/<collection>/<id>.json" }` | `{ "head", "content" }`, `content` is `null` when missing |
| `commit` | `{ "expectedHead", "message", "changes": [{ "path", "content" }] }` | `{ "head" }`, the new head; `content: null` deletes the file |

A `commit` whose `expectedHead` is not the current head answers 409 with
`{ "error": { "code": "head_mismatch", "currentHead" } }`; other errors
answer 500 with `{ "error": { "code", "message" } }`.

So that no other web page can use it, the bridge answers 403 unless the
request is addressed to `127.0.0.1:<port>` or `localhost:<port>`, its
`Origin` is absent or that same address, and its `Content-Type` is
`application/json`. A `commit` that touches a path outside `data/` also
answers 403. With `curl`, pass `-H 'Content-Type: application/json'`:

```sh
curl -s -X POST -H 'Content-Type: application/json' -d '{}' http://127.0.0.1:5173/__repostack/head
```

Writing through the bridge skips the schema: write rows through the page or
follow [data.md](data.md) "Rows written by hand".

## Deploy

`node repostack.mjs deploy` publishes the files in `app/` as they are, plus
`repostack.js` and a `repostack-site.json` holding
`{ "mode": "github", "owner", "repo", "branch": "data" }`. Owner and repo
come from `git remote get-url origin`. There is no build. It pushes one
commit to `gh-pages` on `origin` and leaves your branch, index and
working tree alone. An unchanged site pushes nothing. It adds
`.nojekyll`, and copies `index.html` to `404.html` unless `app/` has one.

GitHub Pages must serve the `gh-pages` branch;
[runbooks/new-app.md](runbooks/new-app.md) turns that on. The site is
public even when the repo is private.

## Rollback

`node repostack.mjs rollback` adds a commit to `gh-pages` whose files equal the
deploy before the current one. Running it twice brings the newer deploy
back; it never goes further back than one step. Rows are not touched.

## Validate

`node repostack.mjs validate` checks every row on the local `data` branch
against `app/repostack.config.js`, prints each bad file and exits 1 if
any is invalid. Run `git fetch origin data:data` first to check what is
on GitHub. `--branch dev-data` checks the try-out rows instead.

On GitHub, the `repostack validate` workflow checks every push to
`data`. A push is invalid when a row breaks its schema, a new row's
`createdBy` is not the GitHub account that pushed (case does not
matter), an edit changes a row's `createdBy` or `createdAt`, or the
pusher's role does not allow the change under the collection's rules
([data.md](data.md), "Who can change a row"). Admins and function jobs
(`github-actions[bot]`) may add rows that name another `createdBy`, so
an admin can move rows to another collection, for example to rename it.
When GitHub cannot say the pusher's role, every changed row in a
collection with rules counts as invalid. Then the workflow:

1. Pushes one commit that puts `data/` back as it was before the push.
   Other files in the push stay. When another push landed in the
   meantime, it builds the revert on top of it and restores only the
   files that the later pushes did not change.
2. Fails and opens an issue "RepoStack: invalid data pushed to data"
   naming the pusher, each commit and each bad file. While that issue is
   open, later reports are added to it as comments.

It reverts nothing, but still fails and opens the issue saying why, when
the data was already invalid before the push, when the commit before the
push cannot be found (a force push), when `data` was pushed as a new
branch that already had history, or when the revert would leave `data/`
empty. Actions cannot block a push, so for the seconds before the revert
lands `list()` throws `ValidationError`.

GitHub runs the copy of this workflow in the pushed commit, so someone
who pushes with git and the `workflow` scope can change it in the same
push. Tokens from the app's token links cannot. The scheduled check
below catches it, and `git log data -- .github/workflows` shows it.

A push whose commit message contains `[skip ci]` (or `[ci skip]`,
`[no ci]`, `[skip actions]`, `[actions skip]`, or a `skip-checks: true`
trailer) starts no workflow at all, so the validate workflow does not
check it. Anyone who can push with git can do that. The scheduled check
below replays such pushes and reports them within six hours; it does not
revert them.

## Workflows

| File | Branch | Runs on |
|---|---|---|
| `.github/workflows/repostack-validate.yml` | `data` | Every push to `data`; its job `fn-<name>` runs a change function after `validate` passed, when the push changed a file under `data/<collection>/` |
| `.github/workflows/repostack-fn-<name>.yml`, cron function | `main` | The schedule, or `gh workflow run` |
| `.github/workflows/repostack-guard.yml` | `main` | Every six hours, or `gh workflow run repostack-guard.yml` |

`repostack-guard.yml` is the scheduled check. It runs
`node repostack.mjs validate --guard` against `data` with its full
history:

- every row on the tip must be valid;
- the files in `.github/workflows` on `data` must be exactly the ones
  `functions sync` generates; any other file there is a problem;
- every push to `data` of the last eight hours, listed by GitHub's
  repository activity API, is checked again as the validate workflow
  would (schema, `createdBy` and `createdAt`, the rules with the
  pusher's role). That catches a push that skipped the validate
  workflow, with `[skip ci]` or an edited workflow. Each problem names
  the push, its pusher and its commit. Pushes the validate workflow
  already reverted are skipped.

It runs from `main`, which only admins can push after
[runbooks/new-app.md](runbooks/new-app.md) step 17, so a push to `data`
cannot switch it off. On a problem it opens one issue, "RepoStack: the
scheduled check of the data branch failed", and no second one while that
is open. It reverts nothing. Each run takes about a minute of Actions
time, so about 120 minutes a month on a private repo.

GitHub runs push workflows from the pushed branch and schedules from the
default branch, so they are split. `node repostack.mjs functions sync` writes
the cron files into your working tree, commits the validate workflow,
with the change functions in it, to the local `data` branch, and removes
files of deleted functions. Bring
`data` up to date first, then publish both:

```sh
git fetch origin data:data
node repostack.mjs functions sync
git add .github/workflows && git commit -m "Sync RepoStack workflows" && git push
git push origin data
```

Do not edit `repostack-*.yml` by hand; the next sync overwrites them.
Other workflow files are left alone.
