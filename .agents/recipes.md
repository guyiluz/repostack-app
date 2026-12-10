# Recipes

Each recipe uses this config. Copy the parts you need.

```js file=app/repostack.config.js
import { z, collection, defineConfig } from './repostack.js'

const login = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/, 'must be a GitHub username')

export default defineConfig({
  collections: {
    points: collection(
      z.object({
        to: login,
        amount: z.number().int().min(1).max(100),
        reason: z.string().min(1).max(200),
        attachment: z.string().optional(),
      }),
    ),
    approvals: collection(z.object({ point: z.string() }), { create: 'maintain', update: 'maintain', delete: 'maintain' }),
    summaries: collection(z.object({ week: z.string(), totals: z.record(z.string(), z.number()) })),
    comments: collection(z.object({ rowId: z.string(), text: z.string().min(1).max(1000) }), { update: 'creator', delete: 'creator' }),
    attachments: collection(
      z.object({
        name: z.string().min(1).max(100),
        dataUrl: z.string().max(150_000).regex(/^data:[\w.+-]+\/[\w.+-]+;base64,[A-Za-z0-9+/=]*$/, 'must be a base64 data URL'),
      }),
      { update: 'creator', delete: 'creator' },
    ),
  },
})
```

A point goes to a teammate by GitHub login (`to`); there is no players
collection, because users are GitHub accounts (see
[data.md](data.md), "Users are GitHub logins").

## Leaderboard

There are no queries, so read the points and add up in the browser.
Group by the lowercased login: `Dana` and `dana` are one account.

```js file=app/leaderboard.js
export const leaderboard = (points) => {
  const totals = new Map()
  for (const point of points) {
    const login = point.to.toLowerCase()
    totals.set(login, (totals.get(login) ?? 0) + point.amount)
  }
  return [...totals]
    .map(([login, total]) => ({ login, total }))
    .sort((left, right) => right.total - left.total || left.login.localeCompare(right.login))
}
```

Call it with `leaderboard(await db.points.list())`, or with only the
approved points (below). It takes rows, not
`db`, so you can check it in Node with sample rows (see
[html.md](html.md), "Check your work"). Reading every point is fine up
to a few thousand rows. Past that, have a job write totals to a collection and
read that instead (see the weekly summary below).

## Form with instant add

Show the row at once, marked as saving, and take it out again if the
write fails. When the write succeeds, `db.subscribe` redraws the list
from `list()` and the real row replaces the placeholder.

```js file=app/add-point.js
export const addPoint = async (db, list, input) => {
  const placeholder = list.ownerDocument.createElement('li')
  placeholder.textContent = `${input.to} +${input.amount} for ${input.reason} (saving…)`
  placeholder.setAttribute('aria-busy', 'true')
  list.prepend(placeholder)
  try {
    return await db.points.create(input)
  } catch (error) {
    placeholder.remove()
    throw error
  }
}
```

The caller catches the error and shows it (see [html.md](html.md)). A
`ValidationError` here means the input broke the schema; nothing was
saved.

## Approval by a role

A point counts once a lead approves it. GitHub has a role for this:
make the leads a team with the Maintain role on the repo
([runbooks/share.md](runbooks/share.md)). In the config above, only
maintainers and admins may create, change or delete `approvals` rows
([data.md](data.md), "Who can change a row"). Each approval is its own
row; a field like `approvedBy` on the point would prove nothing, since
anyone with write can type any login into it.

Count only approvals by someone other than the point's creator:

```js file=app/approvals.js
export const approvedIds = (points, approvals) => {
  const byId = new Map(points.map((point) => [point.id, point]))
  const ids = new Set()
  for (const approval of approvals) {
    const point = byId.get(approval.point)
    if (point === undefined) continue
    if (approval.createdBy.toLowerCase() === point.createdBy.toLowerCase()) continue
    ids.add(point.id)
  }
  return ids
}

export const approve = (db, pointId) => db.approvals.create({ point: pointId })

export const canApprove = (db) => db.approvals.can('create')
```

```js file=app/approved-leaderboard.js
import { approvedIds } from './approvals.js'
import { leaderboard } from './leaderboard.js'

export const approvedLeaderboard = async (db) => {
  const points = await db.points.list()
  const approved = approvedIds(points, await db.approvals.list())
  return leaderboard(points.filter((point) => approved.has(point.id)))
}
```

Show the approve button only when `await canApprove(db)` is `true`. A
writer who calls `approve` anyway gets `PermissionError` and nothing is
saved. Tell the person plainly what the rule does not stop:

- GitHub cannot block a push per row, so the rule holds seconds after
  the push, not before it. A writer can push an approval with git; the
  validate workflow reverts it and opens an issue naming them. Until
  then the approval is on the `data` branch, and a page or a job that
  reads in those seconds counts it.
- Maintain exists only in an organization repo. On a personal repo only
  the owner can approve, and the owner's own points can never be
  approved. Say so, or move the repo to an organization
  ([runbooks/share.md](runbooks/share.md) step 7).
- A lead never approves their own point. With two leads, a point by one
  lead needs the other.
- The validate workflow reads the rule from `app/repostack.config.js` on
  `main`. Anyone who can push `main` can remove it there first. After
  [runbooks/new-app.md](runbooks/new-app.md) step 17 only repo admins
  can; where that step could not run (a private repo on a free plan),
  every writer can.
- The validate workflow lives on the `data` branch, and GitHub runs the
  copy in the pushed commit. Someone who pushes with git and a token
  with the `workflow` scope can change the check in the same push as a
  forged approval. Tokens made from the app's token links cannot (they
  have no workflow permission), and `git log data -- .github/workflows`
  shows who changed it.

If approval must be impossible to fake, RepoStack v1 cannot do it: keep
approvals in a separate app whose repo only the leads can write, or use
a hosted database (see [limits.md](limits.md)).

## Weekly summary job

A cron function adds up last week's approved points into one
`summaries` row. The page then reads one small row instead of every
point.

```js file=functions/weekly-summary.js
import { defineFunction } from '../app/repostack.js'
import { approvedIds } from '../app/approvals.js'

const DAY = 24 * 60 * 60 * 1000

const startOfWeek = (time) => {
  const day = new Date(time)
  day.setUTCHours(0, 0, 0, 0)
  return day.getTime() - ((day.getUTCDay() + 6) % 7) * DAY
}

export default defineFunction({
  on: { cron: '0 6 * * 1' },
  run: async ({ db }) => {
    const end = startOfWeek(Date.now())
    const start = end - 7 * DAY
    const week = new Date(start).toISOString().slice(0, 10)
    if ((await db.summaries.list()).some((summary) => summary.week === week)) return
    const points = await db.points.list()
    const approved = approvedIds(points, await db.approvals.list())
    const totals = {}
    for (const point of points) {
      const time = Date.parse(point.createdAt)
      if (!approved.has(point.id) || time < start || time >= end) continue
      const login = point.to.toLowerCase()
      totals[login] = (totals[login] ?? 0) + point.amount
    }
    await db.summaries.create({ week, totals })
  },
})
```

- It summarizes the full ISO week before the run's week: Monday 00:00
  UTC up to, not including, the next Monday 00:00 UTC. `week` is that
  first Monday: `2026-11-23` for a run on `2026-11-30` or `2026-12-01`.
- It runs Mondays at 06:00 UTC, or later: GitHub can delay scheduled
  runs. A late run, or a manual
  `gh workflow run repostack-fn-weekly-summary.yml` on any day of the
  week, summarizes the same previous week, and does nothing if that
  week's row exists. Runs of one function never overlap, so two runs
  cannot both write it.
- It skips a week that already has a row because that week is over. A
  job that summarizes a period still going on (this Friday's orders)
  must update its row instead, or an early manual run freezes it with
  too few rows. `create` makes its own id, so find the row by a field:

  ```js
  const existing = (await db.summaries.list()).find((summary) => summary.week === week)
  if (existing) await db.summaries.update(existing.id, { totals })
  else await db.summaries.create({ week, totals })
  ```
- A run covers only the week before it. If GitHub skipped the Monday
  run, start it by hand before the next Monday, or that week gets no
  summary.
- Run `node repostack.mjs functions sync` after adding the file, then push
  (see [functions.md](functions.md)).
- To act on each new row instead of on a schedule, use
  `on: { change: 'points' }` and read `event.added`.

## Relations between collections

There are no foreign keys and no joins. A row points at a row of
another collection by holding its `id` in a string field, as
`approvals.point` does above and `comments.rowId` does below. Read both
collections and join them in the browser:

```js file=app/relations.js
export const indexById = (rows) => new Map(rows.map((row) => [row.id, row]))

export const groupBy = (rows, field) => {
  const groups = new Map()
  for (const row of rows) {
    const group = groups.get(row[field])
    if (group === undefined) groups.set(row[field], [row])
    else group.push(row)
  }
  return groups
}

export const deletePointAndComments = async (db, pointId) => {
  const comments = (await db.comments.list()).filter((comment) => comment.rowId === pointId)
  return db.batch((tx) => {
    for (const comment of comments) tx.comments.delete(comment.id)
    tx.points.delete(pointId)
  })
}
```

- Nothing checks that the id exists. The row it points at may have been
  deleted, or someone may have typed any string: skip rows whose target
  is missing, as `approvedIds` does.
- Delete the rows that point at a row in the same `db.batch` as the
  row, so none are left behind. The batch obeys every collection's
  rules: if one comment is someone else's and the rule is `'creator'`,
  the whole batch throws `PermissionError` and nothing is deleted.
- Many to many (a point for several teams): an array of ids,
  `z.array(z.string())`, or a link collection with one row per pair.
- A relation to a person is their login, not an id
  ([data.md](data.md), "Users are GitHub logins").

## Comments on a row

Each comment is its own row in `comments`, with the commented row's id
in `rowId`. Two people commenting at once never conflict, because each
`create` is a new file. The `'creator'` rules let only the author (or a
maintainer) edit or delete a comment.

```js file=app/comments.js
import { groupBy } from './relations.js'

export const pointsWithComments = async (db) => {
  const [points, comments] = await Promise.all([db.points.list(), db.comments.list()])
  const byPoint = groupBy(comments, 'rowId')
  return points.map((point) => ({ point, comments: byPoint.get(point.id) ?? [] }))
}

export const addComment = (db, pointId, text) => db.comments.create({ rowId: pointId, text })

export const renderComments = async (db, list, comments) => {
  const items = []
  for (const comment of comments) {
    const item = list.ownerDocument.createElement('li')
    item.textContent = `${comment.createdBy}: ${comment.text}`
    if (await db.comments.can('delete', comment)) {
      const remove = list.ownerDocument.createElement('button')
      remove.type = 'button'
      remove.textContent = 'Delete'
      remove.addEventListener('click', () => db.comments.delete(comment.id))
      item.append(' ', remove)
    }
    items.push(item)
  }
  list.replaceChildren(...items)
}
```

`list()` returns rows sorted by `id`, which is creation order, so each
group is oldest first. Set the text with `textContent`, never
`innerHTML`: a comment is whatever its author typed. The delete click
has no error handling here; catch and show errors as [html.md](html.md)
does. The page does not hear other people's new comments; call
`pointsWithComments` again on a button or a timer.

## CSV export

The browser builds the file and downloads it; nothing leaves the page.

```js file=app/csv.js
const cell = (value) => {
  if (value === undefined || value === null) return ''
  let text = typeof value === 'object' ? JSON.stringify(value) : String(value)
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

export const toCsv = (rows, columns) =>
  [columns, ...rows.map((row) => columns.map((column) => row[column]))]
    .map((line) => line.map(cell).join(','))
    .join('\r\n') + '\r\n'

export const downloadCsv = (document, fileName, rows, columns) => {
  const url = URL.createObjectURL(new Blob(['\uFEFF', toCsv(rows, columns)], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
```

On a button:
`downloadCsv(document, 'points.csv', await db.points.list(), ['createdAt', 'createdBy', 'to', 'amount', 'reason'])`.
`columns` picks the fields and their order. The leading byte order mark
`'\uFEFF'` makes Excel read the file as UTF-8. A text cell starting with `=`, `+`, `-`
or `@` gets a `'` in front, so a spreadsheet does not run it as a
formula. `toCsv` takes rows, not `db`, so you can check it in Node with
sample rows. Anyone who can read the repo can export it; the button
adds no access.

## Small images and files

Rows are JSON, so a file is stored as a data URL string in a row of its
own collection, `attachments`. The browser shrinks a photo to at most
640 pixels on its longest side as a JPEG; any other file is stored as
it is, if it is small. The row that owns it keeps the attachment's id
(`attachment` on `points`) and loads that one row with `get`.

```js file=app/attachments.js
const MAX_SIDE = 640
const MAX_LENGTH = 150_000

const shrinkPicture = async (file) => {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  for (const quality of [0.8, 0.6, 0.4]) {
    const dataUrl = canvas.toDataURL('image/jpeg', quality)
    if (dataUrl.length <= MAX_LENGTH) return dataUrl
  }
  throw new Error(`${file.name} is too detailed to store, even made smaller`)
}

const readSmallFile = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () =>
      reader.result.length <= MAX_LENGTH ? resolve(reader.result) : reject(new Error(`${file.name} is larger than about 100 KB`))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })

const isPhoto = (file) => ['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type)

export const addPointWithAttachment = async (db, input, file) => {
  const dataUrl = isPhoto(file) ? await shrinkPicture(file) : await readSmallFile(file)
  const attachment = await db.attachments.create({ name: file.name.slice(0, 100) || 'file', dataUrl })
  try {
    return await db.points.create({ ...input, attachment: attachment.id })
  } catch (error) {
    await db.attachments.delete(attachment.id).catch(() => undefined)
    throw error
  }
}

export const showAttachment = async (db, point, container) => {
  if (point.attachment === undefined) return
  const attachment = await db.attachments.get(point.attachment)
  if (attachment === null) return
  const page = container.ownerDocument
  if (attachment.dataUrl.startsWith('data:image/jpeg;')) {
    const image = page.createElement('img')
    image.src = attachment.dataUrl
    image.alt = attachment.name
    container.replaceChildren(image)
  } else {
    const link = page.createElement('a')
    link.href = attachment.dataUrl
    link.download = attachment.name
    link.textContent = attachment.name
    container.replaceChildren(link)
  }
}
```

Use `<input type="file">` (`accept="image/*"` for pictures only) and
pass `input.files[0]`. Tell the person the limits plainly:

- About 100 KB per file. A photo becomes a small JPEG, good for a
  thumbnail or a receipt, not for printing. Larger files, PDFs and video
  belong on a file host; store the link instead ([limits.md](limits.md)).
- Never call `db.attachments.list()` in the page: it downloads every
  file in the collection. Load one with `get(id)`, as above.
- Git keeps every version forever. A deleted or replaced file stays in
  history and the repo only grows; GitHub recommends keeping a repo
  under 1 GB. Plan on hundreds of files, not thousands.
- Each upload is two writes (the file, then the row) and counts toward
  the write limits.
- Everyone who can read the repo can open every file. On a public repo,
  that is everyone. Do not store pictures of people outside the team.
- Only JPEGs, which the app made itself, are shown as images; anything
  else, SVG included, is offered as a download, so a stored file cannot
  run script in the page.
