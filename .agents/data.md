# Data

Rows live on the `data` branch as `data/<collection>/<id>.json`. Every
write is one git commit by the signed-in user. Every read and write asks
GitHub for the current state; `list()` only skips downloading row
versions it already downloaded in this session.

## Define collections

All collections live in `app/repostack.config.js`. Each one is a zod
object schema, using the `z` that `repostack` exports.

```js file=app/repostack.config.js
import { z, collection, defineConfig } from './repostack.js'

const login = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/, 'must be a GitHub username')

export default defineConfig({
  collections: {
    points: collection(
      z.object({
        to: login,
        amount: z.number().int().min(1),
        reason: z.string().max(200),
        approved: z.boolean().optional(),
      }),
    ),
    teams: collection(z.object({ name: z.string().min(1).max(60), members: z.array(login) })),
  },
})
```

Rules, all enforced:

- Collection names: lowercase letters, digits and dashes, starting with a
  letter (`points`, `game-scores`). Not `batch` or `subscribe`.
- Do not declare `id`, `createdAt`, `createdBy` or `updatedAt`. Every row
  gets them.
- Fields not in the schema are rejected, on write and on read.
- Values must be JSON. Store dates as ISO strings
  (`new Date().toISOString()`), not `Date` objects.
- Avoid `.default()`, `.transform()`, `z.coerce`, and methods that
  change the value such as `.trim()` and `.toLowerCase()`. Validation
  runs again on every read and the stored file is what you wrote, so
  make the input already final in the page's code. Checks that only
  accept or reject (`.min()`, `.regex()`, `.refine()`) are fine; a
  `.refine()` message shows as `<field>: <message>`.

## Rows

A row is your fields plus four fields RepoStack sets:

| Field | Value |
|---|---|
| `id` | A ULID. Ids sort in creation order |
| `createdAt`, `updatedAt` | UTC ISO timestamps, `2026-01-31T12:00:00.000Z` |
| `createdBy` | GitHub login of the user who created the row |

Only `createdBy` is checked against GitHub: the validate workflow
reverts a new row whose `createdBy` is not the account that pushed it.
Someone who pushes with git and the `workflow` scope can change that
workflow in the same push; git history shows it
("Who can change a row", below).
`createdAt` and `updatedAt` are set by the writer's browser and only
their format is checked, so anyone with write can fake them. Do not base
a rule (who approved, whether a row was edited) on the timestamps.

The file `data/points/01JE2Y7N5Q8R3S4T5V6W7X8Y9Z.json`:

```json
{
  "id": "01JE2Y7N5Q8R3S4T5V6W7X8Y9Z",
  "createdAt": "2026-12-05T09:30:00.000Z",
  "createdBy": "dana",
  "updatedAt": "2026-12-05T09:30:00.000Z",
  "amount": 5,
  "reason": "Fixed the build",
  "to": "omer"
}
```

## Users are GitHub logins

A user is a GitHub login, such as `dana`. There is no user table:
`createdBy` on every row is a login, and so is
`client.auth.current().identity.login`. To point a row at a person (who
gets the points, who is on a team), store their login in a string
field, as `to` and `members` do above.

- Check the format, as `login` above does. GitHub usernames are 1 to 39
  characters: letters, digits and single hyphens, not starting or
  ending with a hyphen. A format check does not prove the account
  exists or can use the app.
- Logins are case-insensitive: `Dana` and `dana` are one account.
  Compare and group them with `.toLowerCase()`, as the validate
  workflow does for `createdBy`.
- The app cannot list who has access. RepoStack has no call for it, and
  GitHub's `GET /repos/{owner}/{repo}/collaborators` answers only an
  account with write, maintain or admin access to the repo (for an
  organization's repo, only a member of the organization). A read-only
  user can never get the list. You, the agent, can list access with `gh`
  ([runbooks/share.md](runbooks/share.md) step 5).
- What works for every user: a text input for the login, with the
  logins the data already holds offered in a `<datalist>`.

```js file=app/logins.js
export const knownLogins = (points) =>
  [...new Set(points.flatMap((point) => [point.createdBy, point.to]).map((login) => login.toLowerCase()))].sort()
```

## Read and write

Get `db` from a signed-in client (see [html.md](html.md)); a job gets it
as an argument (see [functions.md](functions.md)). Each collection in the
config is a property of `db`.

```js
const db = client.db()

const all = await db.points.list()
const one = await db.points.get('01JE2Y7N5Q8R3S4T5V6W7X8Y9Z')
const added = await db.points.create({ to: 'omer', amount: 5, reason: 'Fixed the build' })
const changed = await db.points.update(added.id, { amount: 10 })
await db.points.delete(changed.id)
```

| Call | Result |
|---|---|
| `list()` | Every row, sorted by `id`. One request for the file list, then one request per 100 rows not downloaded yet in this session, at most four requests at a time |
| `get(id)` | The row, or `null` if there is none |
| `create(input)` | The stored row. Validates first; one commit |
| `update(id, patch, options)` | The stored row. Merges `patch` into the current row; `id`, `createdAt` and `createdBy` never change |
| `delete(id, options)` | Nothing. One commit |

`options` is optional: `{ ifUpdatedAt }` (see "Editing a row the user
saw", below).

Writes made through one `db` run one at a time, in call order, even
when the page does not wait for each. Two quick clicks that change the
same row both land, the second on top of the first, and never conflict
with each other. A write that fails does not stop the ones after it.

There are no queries. Filter and sort the result of `list()` in memory:
`(await db.points.list()).filter((row) => row.to.toLowerCase() === login)`.

## Several writes in one commit

`db.batch` collects writes from a synchronous callback and commits them
together. Either all land or none do.

```js
const results = await db.batch((tx) => {
  tx.teams.update('01JE2Y6M0A1B2C3D4E5F6G7H8J', { members: ['dana', 'omer'] })
  tx.points.create({ to: 'omer', amount: 3, reason: 'Joined the team' })
  tx.points.delete('01JE2Y7N5Q8R3S4T5V6W7X8Y9Z')
})
```

`results` has one entry per write, in call order: `{ collection, id, row }`,
with `row` `null` for a delete. You cannot read inside the callback; read
before it. A later write in the batch sees earlier ones. An empty batch
commits nothing and returns `[]`. `tx.<collection>.update` and
`tx.<collection>.delete` take the same `{ ifUpdatedAt }` as the
collection's own calls.

The callback must not be `async` and must not `await`. An `async`
callback makes `db.batch` throw `ValidationError` (path `batch`) and
commit nothing. Using `tx` after the callback returned throws
`ValidationError` too.

## Conflicts

Writes are compare-and-swap on the branch head. When another commit lands
first, RepoStack re-reads only the rows this write touches:

- None of them changed: it retries, up to 5 attempts with a short random
  wait. After the fifth it throws `HeadMismatchError`.
- One of them changed or was deleted: it throws `ConflictError`.
  `error.current` is the row as it is now, or `null`. Show it and let the
  user decide; do not overwrite it blindly.

`create` never conflicts. `update` or `delete` of an id that does not
exist throws `ConflictError` with `current` `null`, before any commit.

If the connection drops while a commit is on its way, RepoStack checks
GitHub before it reports the failure. When the commit landed, the write
succeeds, so the user's retry does not add the row twice.

## Editing a row the user saw

A conflict only happens when another commit lands during the write. A
user who opened an edit form a minute ago and saves now would overwrite
whatever changed in that minute. Pass the `updatedAt` of the row the
user saw as `ifUpdatedAt`: when the row's `updatedAt` is different now,
`update` and `delete` throw `ConflictError` with `error.current`, and
nothing is written. Without `ifUpdatedAt`, the write applies to
whatever the row is now.

```js file=app/edit-amount.js
import { ConflictError } from './repostack.js'

export const saveAmount = async (db, row, amount, show) => {
  try {
    await db.points.update(row.id, { amount }, { ifUpdatedAt: row.updatedAt })
  } catch (error) {
    if (!(error instanceof ConflictError)) throw error
    show(error.current === null ? 'Someone deleted this row.' : `Someone changed this row to ${error.current.amount} points. Check it and save again.`)
  }
}
```

Here `row` is the object from `list()` that the edit form shows, and
`show` puts a message on the page. After a conflict, redraw from
`list()` so the form holds the current row and its new `updatedAt`.

## Validation

Every write validates the new row before committing; a bad one throws
`ValidationError` and nothing is written. Every read validates too:
`list()` throws one `ValidationError` naming every bad file, and
`get(id)` throws for that row. Rows only go bad when someone edits the
`data` branch outside the app; fix the file there (see
[troubleshooting.md](troubleshooting.md)).

`error.issues` is a list of `{ path, message }`:

- `path` is the row file, `data/points/<id>.json`. For a `create` it
  names the id the new row would have had.
- `message` starts with the field and a colon when one field is wrong:
  `to: must be a GitHub username`, `amount: Expected number, received string`.
  A problem with the whole row has no field:
  `Unrecognized key(s) in object: 'note'`.
- `error.message` joins every `path: message`. It is for logs, not for
  people.

So write a custom message as the words after the field name
(`'must be a GitHub username'`, not `'Teammate must be a GitHub username'`),
and show `issue.message`, with the field swapped for its label:

```js file=app/describe.js
import { ValidationError } from './repostack.js'

const labels = { to: 'Teammate', amount: 'Points', reason: 'Reason' }

export const describe = (error) => {
  if (!(error instanceof ValidationError)) return error.message
  return error.issues
    .map(({ message }) => {
      const [field, ...rest] = message.split(': ')
      return Object.hasOwn(labels, field) && rest.length > 0 ? `${labels[field]}: ${rest.join(': ')}` : message
    })
    .join('; ')
}
```

## Who can change a row

GitHub gives each person one role on the repo. From least to most:
`read`, `triage`, `write`, `maintain`, `admin`. GitHub decides who has
which; RepoStack only reads it. Anyone with `write` can push any file, so
by default anyone with write can create, change and delete every row.

A second argument to `collection` narrows that for one collection:

```js file=app/rules.config.js
import { z, collection, defineConfig } from './repostack.js'

export default defineConfig({
  collections: {
    notes: collection(z.object({ text: z.string().min(1) }), { update: 'creator', delete: 'creator' }),
    prizes: collection(z.object({ name: z.string().min(1) }), { create: 'maintain', update: 'maintain', delete: 'maintain' }),
  },
})
```

| Rule | Who passes |
|---|---|
| `'write'` (the default) | Anyone with write, maintain or admin |
| `'creator'` | The row's `createdBy` (case does not matter), or anyone with maintain or admin |
| `'maintain'` | Maintain or admin |
| `'admin'` | Admin |

`create` takes `'write'`, `'maintain'` or `'admin'`. `update` and
`delete` also take `'creator'`. Any other key or value makes
`defineConfig` throw a `ValidationError` on `collections.<name>`.

Where the roles come from:

- In an organization repo, give the people who need more a team with the
  Maintain role (repo Settings, Collaborators and teams), for example the
  team leads. See [runbooks/share.md](runbooks/share.md).
- A personal repo has no maintain role: every collaborator has write and
  the owner is admin. A `'maintain'` rule there means only the owner. If
  the person needs a group of maintainers, move the repo to an
  organization (free).

What happens when a rule says no:

- In the browser, `create`, `update`, `delete` and `db.batch` throw
  `PermissionError` before they commit. Nothing is written. The message
  says who may:
  `only the row's creator ("dana") or a maintainer can change notes/01JE2Y7N5Q8R3S4T5V6W7X8Y9Z; "omer" has the write role`.
  `error.collection`, `error.id` and `error.action` say which write.
- Someone with write can still push the row with git or edit it on
  github.com. The validate workflow checks every push to `data` seconds
  later. It asks GitHub for the pusher's role, reverts the whole push
  when any row breaks a rule, and opens an issue
  "RepoStack: invalid data pushed to data" that lists the row and the
  same message. For `update` and `delete` the creator is the row's
  `createdBy` before the push, so rewriting `createdBy` does not help.
- Jobs write as `github-actions[bot]` and pass every rule.

So a rule is not a lock. Tell the person:

- A forbidden push is on the `data` branch for the seconds before the
  revert, and git history keeps it.
- The workflow reads the rules from `app/repostack.config.js` on the
  default branch. Anyone with write can change that file and then push
  rows. A ruleset that lets only maintainers push to `main` stops that
  ([runbooks/share.md](runbooks/share.md)).
- The validate workflow lives on the `data` branch. Someone who pushes
  with git and a token with the `workflow` scope can change it in the
  same push. Tokens made from the app's token links cannot, and
  `git log data -- .github/workflows` shows who changed it.

Hide buttons the user cannot use with `can(action, row)`. It resolves to
`true` or `false` and writes nothing. `action` is `'create'`, `'update'`
or `'delete'`; pass the row for `update` and `delete`.

```js file=app/note-buttons.js
export const showNoteButtons = async (db, note, item) => {
  item.querySelector('.edit').hidden = !(await db.notes.can('update', note))
  item.querySelector('.delete').hidden = !(await db.notes.can('delete', note))
}
```

`repostack dev` signs you in as admin, so every rule passes. Try a rule
with `--role write` or `--as <login>` ([deploy.md](deploy.md)).
`node repostack.mjs validate` without `--revert` does not check rules:
it does not know who pushed.

## Rows written by hand

A row file you write or edit yourself on the `data` branch (see
[deploy.md](deploy.md)) must pass the same checks as a row the app
writes. `node repostack.mjs validate` lists every file that breaks one, and
the validate workflow reverts a push that adds one:

- The path is `data/<collection>/<id>.json`, directly in the folder of
  a collection the config defines. Nothing else may live under `data/`:
  no other files, no subfolders, no symlinks.
- `<id>` is letters, digits, `-` and `_`, starting with a letter or a
  digit. It need not be a ULID, but `list()` sorts by `id`, so other ids
  do not sort by creation time. A new row needs an id no row in that
  collection has.
- The file is one JSON object. Key order and spacing do not matter.
- It has `id`, `createdAt`, `createdBy` and `updatedAt`, plus the
  collection's fields and no others.
- `id` equals the file name without `.json`.
- `createdAt` and `updatedAt` are UTC timestamps with seconds and a
  `Z`: `2026-12-05T09:30:00.000Z` (`new Date().toISOString()`) or
  `2026-12-05T09:30:00Z` (`date -u +%Y-%m-%dT%H:%M:%SZ`).
- `createdBy` is a non-empty string. On a new row it is the GitHub
  login that will push it (case does not matter). On an existing row it
  never changes.
- The fields pass the collection's schema.
- The collection's rules allow the change for the account that pushes
  it ("Who can change a row", above).

`node repostack.mjs validate` checks all of these except the push rule for
`createdBy` and the collection rules, which only the workflow can check
because only it knows who pushed.

## Listening for writes

`db.subscribe(listener)` calls `listener(collectionName)` after each
successful write made through that `db`, once per collection the write
touched. In the browser `client.db()` returns the same `db` for the
whole session. It returns a function that stops listening. It does
not hear writes by other users, other tabs or jobs; call `list()` again
for those. [html.md](html.md) shows the render loop.

A listener that throws does not fail the write, which is already
committed, and the other listeners still run. The error goes to
`reportError`, so it shows in the browser console as an uncaught error.

## When the token stops working

When GitHub rejects the signed-in token on any call (it expired, or the
person revoked it), that call throws `AuthError` and the client signs
out: it removes the token from the tab and the device, and
`client.auth.subscribe` listeners get `null`. `client.db()` then throws
`AuthError` until the person signs in again. A page that redraws on
`auth.subscribe`, as [html.md](html.md) shows, switches to the sign-in
form by itself.

## Limits

- A few thousand rows per collection: `list()` fetches every file.
- GitHub rate limits writes per user, so plan on a few hundred writes per
  hour. Each write costs one or more API calls. See [limits.md](limits.md).
