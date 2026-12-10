# Change the app

Use this when the person wants something different in an app that is
already live: a new kind of record, a new field, a new or changed
screen, or a changed job. Run every command inside the project folder.
Follow the marks and rules in [new-app.md](new-app.md) ("How to follow this runbook").

## Ask the person first

Only what the change is, in their words. If the change removes or
renames a field or a collection that already holds data, ask whether
the old values may be dropped (see step 3).

## Steps

### 1. Start from what is published

Run:

```sh
git switch main
git pull --ff-only origin main
git fetch origin data:data
git branch -f dev-data data
```

Check:

```sh
git status --short
git log --oneline -1 data
gh repo view --json viewerPermission --jq .viewerPermission
```

Expect a clean working tree. `git fetch origin data:data` brings the
live rows to your local `data` branch, and `git branch -f dev-data data`
gives `repostack dev` a fresh copy of them to try things on; rows you
add in dev are never published. If `git branch -f` says `dev-data` is
checked out in a worktree, stop `repostack dev` work there and remove
that worktree first. If it refuses because the local `data` branch has commits GitHub
does not have, see [data.md](data.md) step 4 before going on; never force it.

The last command must print `ADMIN`. After [new-app.md](new-app.md)
step 17 only repo admins can push `main`, deploy and sync jobs, so
steps 5 and 6 are refused for anyone else (`push declined due to
repository rule violations`). If it prints `WRITE` or `MAINTAIN`, tell
the person before you start: the repo owner makes the change, or makes
them an admin. `gh api repos/{owner}/{repo}/collaborators --jq '.[] | select(.role_name == "admin") | .login'`
lists the admins. If `gh api repos/{owner}/{repo}/rulesets --jq '.[].name'`
does not list `RepoStack app code` (step 17 was skipped, or a free plan
on a private repo), writers can push too.

### 2. Read the docs for the part you change

`.agents/data.md` for collections and
fields, `html.md` for screens, `functions.md` and [jobs.md](jobs.md) for jobs.

### 3. Make the change

- New collection: add it to `app/repostack.config.js`. Nothing else is
  needed; the folder appears with the first row.
- New field: make it `.optional()` in the schema. Existing rows do not
  have it, and every read validates every row. If every row must have
  it, this run is the first of three: "Add a field every row must
  have", below.
- Renamed, removed or retyped field: existing rows no longer match the
  schema. Ask the person, then follow "Rename, retype or remove a
  field", below. Never change the schema and the rows in one go.
- Renamed or removed collection: follow "Rename or remove a
  collection", below.
- Screens: edit `app/index.html`, `app/app.js`, or add `.js` and `.css`
  files under `app/`.
- Jobs: follow [jobs.md](jobs.md) instead of the rest of this runbook.
- `AGENTS.md` ("Files") and `README.md`: update them when what the app
  does or its files change.

Check:

```sh
node --input-type=module -e "const { default: config } = await import('./app/repostack.config.js'); console.log(Object.keys(config.collections).join(' '))"
node --check app/app.js
node repostack.mjs validate
```

Then run the collection check, the last command in the Check of
[new-app.md](new-app.md) step 10.

Expect the collection names, no syntax error, `validate` passing on
the local `data` branch with the new schema, and no output from the
collection check. If `validate` fails, the listed rows do not match the
new schema: go back to the field rules above. If it says
`unknown collection`, rows remain in a collection the config no longer
has: put the collection back and follow "Rename or remove a
collection", below. If the collection check prints lines, fix each
`db.<name>` or job it names.

### 4. Try it on this machine [ask in guided]

Run:

```sh
node repostack.mjs dev
```

Open the address it prints, try the change, then stop the server. In
guided mode show the person and wait for a yes. "Check your work" in
`.agents/html.md` lists what to try.

### 5. Save and publish the code [ask in guided]

Only an admin can push `main` (step 1). If a job changed, follow
[jobs.md](jobs.md) steps 3 and 4 instead, then come back for step 6.

Run:

```sh
git add -A
git commit -m "<what changed, in a few words>"
git push origin main
```

Check:

```sh
git status --short
git log --oneline -1 origin/main
```

Expect no output from `git status` and your commit on `origin/main`.

### 6. Deploy [ask in guided]

Run:

```sh
node repostack.mjs deploy
```

Check:

```sh
git ls-remote origin gh-pages
gh api repos/{owner}/{repo}/pages --jq .status
```

Expect `built` after a minute or two; then reload the site. Tell the
person what changed and that they may need to reload the page.

### 7. Undo a bad deploy [always ask]

If the new version is broken and the person wants the previous one back:

Run:

```sh
node repostack.mjs rollback
```

Check: the site shows the previous version after the Pages build
(`gh api repos/{owner}/{repo}/pages --jq .status` prints `built`).
Running rollback again brings the newer version back. Then fix the code
and deploy again.

## Why some changes take more than one publish

Two checks read the schema, and they do not read the same copy:

- The validate workflow on GitHub checks every push to `data` against
  `app/repostack.config.js` on `origin/main`, the last code pushed to
  `main`. Not your local copy, and not the deployed site.
- The live site checks every row it reads against the config it was
  deployed with. One row that does not match makes `list()` fail for
  everyone.

So when old rows must change with the schema, neither order works in
one go. Rows fixed first are checked against the old config on
`origin/main` and reverted (a field the old schema does not know is
`Unrecognized key`). A schema pushed first makes the data invalid:
every later push to `data` fails its check, the scheduled check opens
an issue, and once deployed the site cannot read the collection.
Instead, change the schema so it accepts both the old and the new
rows, publish, fix the rows, then make the schema strict and publish
again.

## Add a field every row must have

1. Add the field as `.optional()`, or with `.default(<value>)` if old
   rows should read as that value until they are filled in (only for
   now: step 3 removes it), and make the screens write it. Do
   steps 3 to 6. Old rows stay valid; new rows get the field.
2. Backfill: give every old row a value. For a few rows, edit them in
   the live app. For many, follow [data.md](data.md) step 3: after
   `git worktree add`, this sets the field on every row of the
   collection that lacks it (`<value>` is JSON: `0`, `false`,
   `'"none"'`):

   ```sh
   node --input-type=module -e "
   import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
   const [dir, field, value] = process.argv.slice(1)
   const now = new Date().toISOString()
   for (const name of readdirSync(dir).filter((file) => file.endsWith('.json'))) {
     const row = JSON.parse(readFileSync(dir + '/' + name, 'utf8'))
     if (Object.hasOwn(row, field)) continue
     writeFileSync(dir + '/' + name, JSON.stringify({ ...row, [field]: JSON.parse(value), updatedAt: now }, null, 2) + '\n')
   }
   " ../<app-name>-data/data/<collection> <field> <value>
   ```

   Then commit, validate and push as data.md step 3 says. The push
   must pass the collection's `update` rule; an admin always does.
3. Make the field required: remove `.optional()` or `.default(...)`.
   Run `git fetch origin data:data` and `node repostack.mjs validate`.
   It lists every row still without the field, for example one added
   from a page opened before the deploy; backfill those too. When it
   passes, do steps 3 to 6.

## Rename, retype or remove a field

The same three publishes:

- Remove: make the field `.optional()` and take it out of the screens;
  publish. Remove it from every row (data.md step 3), only if the
  person agreed the old values may go; git history keeps them. Then
  remove it from the schema; `validate` must pass; publish. Or stop
  after the first publish and leave the field optional.
- Rename or retype: add the new field as `.optional()` next to the old
  one, made optional too, and make the screens write only the new one;
  publish. In every row, copy or convert the old value into the new
  field and drop the old one. Then make the new field required, remove
  the old one, run `validate`, and publish.

## Rename or remove a collection

Rows of a collection the config does not define are invalid, so the
rows move or go before the collection leaves the config. Moving rows
needs a repo admin: the validate workflow accepts a new row whose
`createdBy` is someone else only when an admin pushes it. Check with
`gh repo view --json viewerPermission --jq .viewerPermission`.

Rename `<old>` to `<new>`, in one sitting:

1. Add `<new>` to `app/repostack.config.js` with the same schema and
   rules, and keep `<old>`. Change every `db.<old>` in `app/` and
   `functions/` to `db.<new>`, and any job's `on: { change: '<old>' }`.
   Do steps 3 to 5, but do not deploy yet: the live site still writes
   to `<old>`.
2. Move the rows. Each file keeps its `id`, `createdBy` and
   `createdAt`; only its folder changes.

   ```sh
   git fetch origin data:data
   git worktree add ../<app-name>-data data
   mkdir -p ../<app-name>-data/data/<new>
   for file in $(git -C ../<app-name>-data ls-files data/<old>); do git -C ../<app-name>-data mv "$file" data/<new>/; done
   git -C ../<app-name>-data commit -m "Move <old> rows to <new>"
   node repostack.mjs validate
   git -C ../<app-name>-data push origin data
   git worktree remove ../<app-name>-data
   ```

   Check: `gh run list --branch data --limit 1` shows the
   `repostack validate` run succeeding. If it failed, read the issue it
   opened ([data.md](data.md) step 6).
3. Deploy (step 6).
4. Run `git fetch origin data:data` and
   `git ls-tree --name-only data data/<old>/`. If it lists rows (added
   by someone whose page was older than the deploy), move them as in 2.
   When it prints nothing, remove `<old>` from the config and do steps
   3 to 6.

Remove a collection and all its rows [always ask]: ask the person and
get a clear yes. The rows leave the app; git history keeps them.

1. Take every `db.<name>` and every job on it out of `app/` and
   `functions/`, and keep the collection in the config. Do steps 3 to 6.
2. Delete the rows. The push must pass the collection's `delete` rule;
   an admin always does.

   ```sh
   git fetch origin data:data
   git worktree add ../<app-name>-data data
   git -C ../<app-name>-data rm -r -q data/<name>
   git -C ../<app-name>-data commit -m "Remove <name> rows"
   git -C ../<app-name>-data push origin data
   git worktree remove ../<app-name>-data
   ```

3. Remove the collection from the config. `validate` must pass. Do
   steps 3 to 6.
