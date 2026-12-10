# The page (HTML and JavaScript)

An app is static files in `app/` that the browser runs as written: HTML,
CSS and JavaScript modules. No framework, no bundler, no build step. RepoStack
itself is one file next to the page, `app/repostack.js`, imported by
relative path.

## `app/index.html`

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="color-scheme" content="light dark" />
    <title>Points</title>
    <link rel="icon" href="data:," />
    <link rel="stylesheet" href="style.css" />
  </head>
  <body>
    <header class="app-header">
      <span class="app-name">Points</span>
      <nav id="account" aria-label="Account" hidden>
        <span>Signed in as <strong id="user"></strong></span>
        <button id="refresh" type="button" class="secondary small">Refresh</button>
        <button id="sign-out" type="button" class="secondary small">Sign out</button>
      </nav>
    </header>
    <main>
      <form id="sign-in" class="sign-in" hidden>
        <h1>Sign in</h1>
        <p>
          Paste a GitHub token that can read and write this repo.
          <a id="create-token" href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noreferrer">Create a token</a>
        </p>
        <p class="help">
          Added as a collaborator to someone's personal repo?
          <a id="create-classic-token" href="https://github.com/settings/tokens/new?scopes=repo" target="_blank" rel="noreferrer">Create a classic token</a>
          instead.
        </p>
        <input name="username" autocomplete="username" aria-hidden="true" tabindex="-1" class="visually-hidden" />
        <label for="token">GitHub token</label>
        <input id="token" name="token" type="password" autocomplete="current-password" required />
        <label class="check" hidden><input name="remember" type="checkbox" /> Keep me signed in on this device</label>
        <button>Sign in</button>
      </form>
      <section id="app" hidden>
        <h1>Points</h1>
        <form id="add-point" class="card" hidden>
          <label for="point-to">Teammate</label>
          <input id="point-to" name="to" required aria-describedby="point-to-help" />
          <p id="point-to-help" class="help">Their GitHub username.</p>
          <label for="point-amount">Points</label>
          <input id="point-amount" name="amount" type="number" min="1" value="1" required />
          <label for="point-reason">Reason</label>
          <input id="point-reason" name="reason" required maxlength="200" />
          <button>Give points</button>
        </form>
        <p id="loading" class="skeleton" hidden>Loading points…</p>
        <p id="empty" class="empty" hidden>No points yet.</p>
        <ul id="points" class="list"></ul>
      </section>
      <p id="status" class="status" role="status"></p>
    </main>
    <script type="module">
      import { createClient } from './repostack.js'
      import config from './repostack.config.js'
      import { start } from './app.js'

      start(document, createClient({ config }))
    </script>
  </body>
</html>
```

- Import RepoStack from `./repostack.js` and your own files the same
  way: a relative path with the `.js` extension. Never edit
  `app/repostack.js`; `.agents/runbooks/upgrade.md` replaces it.
- Other packages from npm do not work in the page, because nothing
  bundles them. Use what the browser has.
- `style.css` is the template's stylesheet. [design.md](design.md) lists
  its classes and the page patterns built from them; read it before you
  build or change a screen.
- `start` gets the promise from `createClient`, not the client, so a
  client that cannot start (no `repostack-site.json`) shows why in
  `#status` instead of a blank page.
- The sign-in form has three fields. `token` is the GitHub token, marked
  `current-password` so the browser's password manager can save and fill
  it. `username` is hidden; `app.js` sets it to `<owner>/<repo>` so the
  saved token is filed under the app's repo. `remember` is "Keep me
  signed in", unticked, and its label ships `hidden`. Read
  [auth.md](auth.md) ("Where the token lives") before you show it.

## The client

`await createClient({ config })` returns `{ auth, db, mode, github }`. It reads
`./repostack-site.json` to decide where data lives: the local `dev-data`
branch under `repostack dev` (`mode: 'dev'`), or the GitHub repo the site
was deployed from (`mode: 'github'`). You do not pass the owner or repo.

`client.github` is `{ owner, repo, branch }` of the data repo in GitHub
mode, and `null` in dev mode or when only `connect` is given. Use it for
the token link: `if (client.github !== null) link.href = tokenSetupUrl(client.github)`
(see [auth.md](auth.md)).

Opening `index.html` as a file, or from another static server, fails with
`ForgeError` "could not load .../repostack-site.json". Use
`node repostack.mjs dev`.

Two options replace the site file:

- `github: { owner, repo, branch }` points the client at a repo
  directly. `branch` defaults to `data`.
- `connect: (token) => forge` replaces GitHub entirely. With
  `createMemoryStore` it gives a demo or test page with no network; any
  token signs in as the account you open, and rows vanish on reload.

```js
import { createClient, createMemoryStore } from './repostack.js'
import config from './repostack.config.js'

const store = createMemoryStore()
export const demo = await createClient({ config, connect: () => store.open({ login: 'demo' }) })
```

## `app/app.js`

The pattern: sign in, take one `db` from the client, subscribe to it,
and redraw from `list()` after every write, on Refresh and when the tab
comes back. Disable a form's buttons while its call runs, so a double
click writes once. Sign out empties everything the last person saw.

```js file=app/app.js
import { ConflictError, PermissionError, ValidationError, tokenSetupUrl } from './repostack.js'

const describe = (error) => {
  if (error instanceof ValidationError) return error.issues.map((issue) => issue.message).join(', ')
  if (error instanceof ConflictError) return 'Someone else changed this. The list is up to date now.'
  if (error instanceof PermissionError) return `Not allowed: ${error.message}`
  return error.message
}

const busy = async (form, work) => {
  const buttons = [...form.querySelectorAll('button')]
  for (const button of buttons) button.disabled = true
  form.setAttribute('aria-busy', 'true')
  try {
    await work()
  } finally {
    for (const button of buttons) button.disabled = false
    form.removeAttribute('aria-busy')
  }
}

export async function start(page, connecting) {
  const signIn = page.querySelector('#sign-in')
  const account = page.querySelector('#account')
  const app = page.querySelector('#app')
  const form = page.querySelector('#add-point')
  const loading = page.querySelector('#loading')
  const empty = page.querySelector('#empty')
  const list = page.querySelector('#points')
  const status = page.querySelector('#status')
  let db = null

  const show = (message) => {
    status.textContent = message
  }

  let client
  try {
    client = await connecting
  } catch (error) {
    show(describe(error))
    return
  }

  if (client.github !== null) {
    page.querySelector('#create-token').href = tokenSetupUrl(client.github)
    page.querySelector('#create-classic-token').href =
      `https://github.com/settings/tokens/new?scopes=repo&description=${encodeURIComponent(client.github.repo)}`
    signIn.elements.username.defaultValue = `${client.github.owner}/${client.github.repo}`
  }

  const offerToPasswordManager = async (token) => {
    if (!('PasswordCredential' in window)) return
    try {
      await navigator.credentials.store(new PasswordCredential({ id: signIn.elements.username.value, password: token }))
    } catch {}
  }

  const render = async () => {
    const current = db
    try {
      const rows = await current.points.list()
      if (db !== current) return
      list.replaceChildren(
        ...rows.map((row) => {
          const item = page.createElement('li')
          item.textContent = `${row.to} +${row.amount} for ${row.reason} (from ${row.createdBy})`
          return item
        }),
      )
      empty.hidden = rows.length > 0
      show('')
    } catch (error) {
      show(describe(error))
    } finally {
      if (db === current) loading.hidden = true
    }
  }

  const signedIn = async (session) => {
    signIn.hidden = true
    app.hidden = false
    account.hidden = false
    page.querySelector('#user').textContent = session.identity.login
    loading.hidden = false
    empty.hidden = true
    const current = client.db()
    db = current
    db.subscribe(render)
    render()
    const allowed = await current.points.can('create').catch(() => false)
    if (db !== current) return
    form.hidden = !allowed
    if (allowed) form.elements.to.focus()
  }

  const signedOut = () => {
    db = null
    app.hidden = true
    account.hidden = true
    form.hidden = true
    page.querySelector('#user').textContent = ''
    list.replaceChildren()
    form.reset()
    signIn.reset()
    show('')
    signIn.hidden = false
  }

  client.auth.subscribe((session) => (session ? signedIn(session) : signedOut()))

  signIn.addEventListener('submit', (event) => {
    event.preventDefault()
    busy(signIn, async () => {
      show('Signing in…')
      try {
        const token = signIn.elements.token.value.trim()
        await client.auth.signIn(token, { remember: signIn.elements.remember.checked })
        offerToPasswordManager(token)
      } catch (error) {
        show(describe(error))
      }
    })
  })

  form.addEventListener('submit', (event) => {
    event.preventDefault()
    busy(form, async () => {
      show('Saving…')
      try {
        await db.points.create({
          to: form.elements.to.value.trim(),
          amount: Number(form.elements.amount.value),
          reason: form.elements.reason.value.trim(),
        })
        form.reset()
        show('')
        form.elements.to.focus()
      } catch (error) {
        show(describe(error))
      }
    })
  })

  page.querySelector('#refresh').addEventListener('click', () => render())
  page.querySelector('#sign-out').addEventListener('click', () => client.auth.signOut())
  page.addEventListener('visibilitychange', () => {
    if (page.visibilityState === 'visible' && db !== null) render()
  })

  client.auth.restore().then(
    (identity) => identity ?? signedOut(),
    (error) => {
      signedOut()
      show(describe(error))
    },
  )
}
```

The scaffold's `app/app.js` does the same for notes, and also shows a
`ValidationError` under the field it is about (`markErrors`, tied to the
field with `aria-describedby`) and a read-only notice when
`can('create')` is false. When the client signs itself out, for example
because GitHub stopped accepting the token, it calls the `subscribe`
listener with `null`, so `signedOut` runs the same as after Sign out.

```js file=app/repostack.config.js
import { z, collection, defineConfig } from './repostack.js'

export default defineConfig({
  collections: {
    points: collection(
      z.object({
        to: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/, 'must be a GitHub username'),
        amount: z.number().int().min(1),
        reason: z.string().max(200),
      }),
    ),
  },
})
```

`to` is the teammate's GitHub login: a user is always a login (see
[data.md](data.md), "Users are GitHub logins"). `describe` shows each
`issue.message`, which starts with the field (`to: must be a GitHub username`);
[data.md](data.md) ("Validation") shows how to swap in a label.

## Rules for the page

- Everything in `app/` is published on a public site, even when the repo
  is private. Never put tokens, personal data or secrets in it, and know
  that a list of logins in the code (who are the leads) is public too.
- `client.db()` returns the same `db` for the whole session, so one
  `db.subscribe` hears every write this tab makes. After a sign-out and
  a new sign-in it returns a new `db`; subscribe again, as `app.js` does.
- `db.subscribe` fires after your own writes only. To see other users'
  writes, call `list()` again: on a button, on `visibilitychange`, or on
  a timer of a minute or more. Every `list()` is a GitHub API call.
- Draw row values with `textContent`, never `innerHTML`. Rows are written
  by other people.
- A URL from a row goes into `href` or `src` only if it is `https:`.
  Anyone with write access can store `javascript:alert(1)` in a row, and
  a link with it runs in every reader's session:

  ```js
  export const safeUrl = (value) => {
    try {
      const url = new URL(value)
      return url.protocol === 'https:' ? url.href : null
    } catch {
      return null
    }
  }
  ```

  Set `link.href` only when `safeUrl(row.link)` is not `null`, and show
  the text without a link otherwise. A schema check
  (`z.string().url().startsWith('https://')`) helps but does not replace
  this: a row can be pushed without passing through the page.
- Form values are strings. Convert them (`Number(...)`, `=== 'on'`)
  before writing, or the schema rejects them.
- Show that a write is in progress and disable its buttons until it ends
  (`busy` above). A write makes several GitHub API calls in a row, so it
  is not instant, and a second click would write twice.
- How it looks, its states and its accessibility: [design.md](design.md).
- When a collection has rules ([data.md](data.md), "Who can change a
  row"), hide the buttons a person cannot use with
  `await db.<collection>.can(action, row)`. A write that breaks a rule
  throws `PermissionError`.
- Writes can fail after you show them. Catch every write and show the
  error. [recipes.md](recipes.md) has an instant add that rolls back.

## Signed-in user

`client.auth.current()` is `{ identity, forge }` or `null`, where
`identity` is `{ login, name, avatarUrl }` from GitHub. Compare
`identity.login` with a row's `createdBy` to mark the user's own rows.
See [auth.md](auth.md) for the sign-in calls and the token link.

## Check your work

An app has no test runner and needs none. Do not add one or any other
dependency. Check a change with what the project already has, from the
app's folder:

1. Syntax: `node --check app/app.js`, and the same for every other `.js`
   file you wrote. It does not catch a wrong collection or property
   name.
2. Collection names: [runbooks/new-app.md](runbooks/new-app.md) step 10
   has a command that lists every `db.<name>` in `app/` and
   `functions/`, and every change job, whose collection is not in the
   config.
3. Logic: keep sums, dates and filters in their own module that takes
   rows and returns values, like `leaderboard` in
   [recipes.md](recipes.md), and run it in Node with sample rows:
   `node --input-type=module -e "import { leaderboard } from './app/leaderboard.js'; console.log(leaderboard([{ to: 'Dana', amount: 2 }, { to: 'dana', amount: 3 }]))"`
   prints `[ { login: 'dana', total: 5 } ]`.
4. The page: `node repostack.mjs dev --port 0` in the background, then use
   it as the person would. You are signed in as your GitHub account, so
   the sign-in form is skipped. Add, change and delete rows, and submit
   a bad value to see its message: one the HTML input accepts but the
   schema rejects, because the browser blocks values that break the
   input's own limits (`required`, `maxlength`) before your code runs. Rows you add go to the local
   `dev-data` branch and never reach the live app. If you can drive a
   browser, do it yourself. If not, use happy-dom from a scratch folder
   outside the app (never install it in the app):

   ```sh
   mkdir ../<app-name>-check && cd ../<app-name>-check
   npm init -y && npm pkg set type=module && npm install happy-dom
   ```

   `check.mjs`, run with `node check.mjs <url>`, loads the real page,
   fills the scaffold's note form and prints the rows, which state
   elements are shown (hidden ones are left out) and the status. Change
   the selectors to your screens:

   ```js
   import { Browser } from 'happy-dom'

   const local = (url) => url.startsWith('http://127.0.0.1')
   const browser = new Browser({
     settings: {
       enableJavaScriptEvaluation: true,
       suppressInsecureJavaScriptEnvironmentWarning: true,
       fetch: { interceptor: { beforeAsyncRequest: async ({ request }) => (local(request.url) ? undefined : new Response('blocked', { status: 599 })) } },
     },
   })
   const page = browser.newPage()
   await page.goto(process.argv[2])
   await page.waitUntilComplete()
   const document = page.mainFrame.document
   const settle = () => new Promise((resolve) => setTimeout(resolve, 1000))
   const shownStates = () => ['#add-note', '#read-only', '#loading', '#empty'].filter((selector) => document.querySelector(selector).closest('[hidden]') === null)
   const rows = () => [...document.querySelectorAll('#note-list li')].map((item) => item.textContent)
   const show = (label) => console.log(`${label}:`, rows(), '| shown:', shownStates().join(' '), '| status:', document.querySelector('#status').textContent)

   await settle()
   show('loaded')
   const form = document.querySelector('#add-note')
   form.elements.text.value = 'hello from the check'
   form.requestSubmit()
   await settle()
   show('after add')
   console.log(page.virtualConsolePrinter.readAsString())
   await browser.close()
   ```

   happy-dom is not a browser: it has no layout or CSS. Go through
   "Before you show the person" in [design.md](design.md), and ask the
   person to look at the page too.
5. The data: every write in dev is a commit on `dev-data`.
   `git log --oneline -5 dev-data` and
   `git show dev-data:data/<collection>/<id>.json` show what was stored.
   [deploy.md](deploy.md) "The dev bridge" lists the calls you can make
   with `curl`. `node repostack.mjs validate` checks the real rows on `data`
   against the config; run it after each schema change.
6. Other people: start a second server as them,
   `node repostack.mjs dev --port 0 --as <login>`, and use the app there. Both
   servers share `dev-data`, so each sees the other's rows after a
   reload. `node repostack.mjs validate --branch dev-data` checks those rows
   against the config.

A job does not run on this machine (`functions run` works only in
Actions). Check its logic as in point 3, then run it on GitHub with
`gh workflow run` ([runbooks/jobs.md](runbooks/jobs.md) step 5).
