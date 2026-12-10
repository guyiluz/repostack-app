# Designing a page

A RepoStack app should look finished and be easy to use with nothing but
plain HTML and one small stylesheet, `app/style.css`. No framework, no CSS
library, no CDN, no web fonts, no icon font. The stylesheet already has a
light and a dark theme, a readable column, form fields, buttons, lists,
tables and the states every screen needs. Use it before you write CSS.

Read [html.md](html.md) for how the page signs in, reads and writes. This
page is about how it looks and behaves. The look itself is `DESIGN.md`
at the root of the app; "Pick a look" below changes it.

## Start from the template

The template's `app/index.html` is the skeleton of every screen:

```html
<link rel="stylesheet" href="style.css" />

<header class="app-header">
  <span class="app-name">Points</span>
  <nav id="account" aria-label="Account" hidden>
    <span>Signed in as <strong id="user"></strong></span>
    <button id="refresh" type="button" class="secondary small">Refresh</button>
    <button id="sign-out" type="button" class="secondary small">Sign out</button>
  </nav>
</header>
<main>
  <form id="sign-in" class="sign-in" hidden>...</form>
  <section id="screen" hidden>...</section>
  <p id="status" class="status" role="status"></p>
</main>
```

- One `<header class="app-header">` with the app's name and, once signed
  in, who is signed in, Refresh and Sign out.
- One `<main>`: a centered column about 40rem wide. Use
  `<main class="wide">` for dashboards and wide tables.
- One `<h1>` per screen. Sections under it get `<h2>`.
- `#status` is the last thing in `<main>`. It takes no space while empty
  but stays in the page, so screen readers read the next message; never
  hide it. It sticks to the bottom of the window while it has text.
- Show and hide with the `hidden` attribute, never with inline styles.
  `style.css` makes `hidden` win over every class.

## What `style.css` gives you

Plain elements are styled without a class: headings, paragraphs, links,
`label`, `input`, `select`, `textarea`, `button`, `table`, `small`, `code`.
A `label` sits above its field. A `button` is the primary action.

| Class | Put it on | For |
|---|---|---|
| `app-header`, `app-name` | `header`, its first child | The bar at the top |
| `wide` | `main` | Up to 72rem instead of 40rem |
| `card` | `form`, `section`, `article` | A box with a border and a shadow |
| `grid` | a wrapper of cards | Cards side by side, one column on a phone |
| `stat` | `strong` in a card | A big number |
| `toolbar` | a wrapper of fields and buttons | One row of filters or actions that wraps on a phone |
| `list` | `ul`, `ol` | Rows with a border between them; the first child of each `li` takes the free space. `ol.list` numbers them |
| `badge`, `badge success`, `badge warning`, `badge danger` | `span` | A short label: a role, a state, a count |
| `scroll` | a `div` around a `table` | Scroll the table sideways on a phone instead of the page |
| `number` | `td`, `th` | Right-aligned numbers |
| `secondary`, `danger`, `small` | `button` | Less important, destructive, compact |
| `help`, `error` | `p` after a field | Help text, and the field's error (hidden while empty) |
| `check` | `label` around a checkbox | Checkbox and text on one line |
| `empty` | `p` | Nothing here yet |
| `notice` | `p` | A note for this person, such as read-only access |
| `skeleton` | `p` | A placeholder while the first list loads; its text is read by screen readers only |
| `status` | `#status` | Messages; takes no space while empty |
| `muted` | any text | Secondary text |
| `visually-hidden` | any element | For screen readers only |
| `sign-in` | the sign-in form | A centered card |

Its variables are on `:root`: colors (`--bg`, `--surface`, `--text`,
`--muted`, `--border`, `--field-border`, `--accent`, `--danger`, `--success`, `--warning`),
spacing (`--space-1` to `--space-6`), `--radius`, `--shadow` and the type
scale (`--step--1` to `--step-3`). To give the app its own color, change
`--accent` and `--accent-hover` in both themes, light at the top and dark
in `@media (prefers-color-scheme: dark)`, and check the contrast. Add a
rule to `style.css` only when no class fits, and build it from these
variables.

## Page patterns

### List with an add form

```html
<section id="screen" hidden>
  <h1>Lunch orders</h1>
  <form id="add-order" class="card" hidden>
    <label for="order-dish">Dish</label>
    <input id="order-dish" name="dish" required maxlength="80" aria-describedby="order-dish-help order-dish-error" />
    <p id="order-dish-help" class="help">As it is written on the menu.</p>
    <p id="order-dish-error" class="error"></p>
    <button>Add order</button>
  </form>
  <p id="read-only" class="notice" hidden>You can see the orders but not add any.</p>
  <p id="loading" class="skeleton" hidden>Loading orders…</p>
  <p id="empty" class="empty" hidden>No orders yet.</p>
  <ul id="orders" class="list"></ul>
</section>
```

Each row: the text first, then its actions as `secondary small` buttons
(a list full of red buttons shouts; keep `danger` for the Delete in a
detail view). Draw the actions only when `can` says yes:

```js file=app/rows.js
export const orderRow = async (page, db, order, remove) => {
  const item = page.createElement('li')
  const text = page.createElement('span')
  const by = page.createElement('small')
  text.textContent = order.dish
  by.textContent = order.createdBy
  item.append(text, by)
  if (await db.orders.can('delete', order)) {
    const button = page.createElement('button')
    button.type = 'button'
    button.className = 'secondary small'
    button.textContent = 'Delete'
    button.setAttribute('aria-label', `Delete ${order.dish}`)
    button.addEventListener('click', () => remove(order, button))
    item.append(button)
  }
  return item
}
```

### Dashboard of cards with numbers

```html
<main class="wide">
  <h1>This week</h1>
  <div class="grid">
    <section class="card"><h2 class="muted">Open</h2><strong class="stat" id="open-count">0</strong></section>
    <section class="card"><h2 class="muted">Done</h2><strong class="stat" id="done-count">0</strong></section>
    <section class="card"><h2 class="muted">People</h2><strong class="stat" id="people-count">0</strong></section>
  </div>
</main>
```

Put the number in `stat` and say what it counts in the heading above it.

### Leaderboard

```html
<h2>Leaderboard</h2>
<ol id="leaderboard" class="list"></ol>
```

Each `li` is `<span>login</span> <span class="badge">12</span>`. `ol.list`
numbers the places. Compute the totals in their own module, keyed by
lowercase login in a `Map`, so `Dana` and `dana` are one person and a
login like `constructor` is just a key, like `leaderboard` in
[recipes.md](recipes.md).

### Table with filters

```html
<form id="filters" class="toolbar" role="search">
  <div>
    <label for="filter-text">Search</label>
    <input id="filter-text" name="text" type="search" />
  </div>
  <div>
    <label for="filter-state">State</label>
    <select id="filter-state" name="state">
      <option value="">All</option>
      <option value="open">Open</option>
      <option value="done">Done</option>
    </select>
  </div>
</form>
<div class="scroll">
  <table>
    <caption class="visually-hidden">Tasks</caption>
    <thead><tr><th scope="col">Task</th><th scope="col">Owner</th><th scope="col">State</th><th scope="col" class="number">Points</th></tr></thead>
    <tbody id="tasks"></tbody>
  </table>
</div>
<p id="no-match" class="empty" hidden>No task matches these filters.</p>
```

Filter rows already loaded on `input` events; do not call `list()` per
keystroke. Every `list()` is a GitHub API call.

### Detail and edit view

```html
<article id="detail" class="card" hidden>
  <h1 id="detail-title"></h1>
  <p><span id="detail-state" class="badge"></span> <small id="detail-meta"></small></p>
  <form id="edit">
    <label for="edit-title">Title</label>
    <input id="edit-title" name="title" required aria-describedby="edit-title-error" />
    <p id="edit-title-error" class="error"></p>
    <div class="toolbar">
      <button>Save</button>
      <button type="button" id="cancel" class="secondary">Cancel</button>
      <button type="button" id="delete" class="danger">Delete</button>
    </div>
  </form>
</article>
```

Fill the fields from the row when the view opens. On `ConflictError`,
show the other person's version and let the person choose; never save
over it.

### Sign-in

Keep the template's sign-in form as it is: the token field with its
label, both token links, the hidden `username` field for the password
manager, and the "Keep me signed in" box with `hidden` on its label.
[auth.md](auth.md) ("Before you offer Keep me signed in") says when it is
safe to remove that `hidden`.

## Words

- Name things the way the person did when they described the app.
- A button says what it does: "Add order", "Give points", "Save". Not
  "Submit" or "OK".
- A label is a noun ("Dish", "Teammate"); help text says what to type
  ("Their GitHub username").
- Messages say what happened and what to do: "Not saved. The dish is
  missing." Not "Error" or "Something went wrong".
- Show `error.issues` messages next to their fields (the template's
  `markErrors`). Rewrite them for people when a field has a clear rule
  ([data.md](data.md), "Validation").
- Write logins as GitHub shows them; never invent display names.

## States

Every screen that lists rows has all of these:

| State | What the person sees | How |
|---|---|---|
| Loading | A `skeleton` where the list will be | Show it before the first `list()`, hide it when it returns or fails |
| Empty | One `empty` line that says what will be here | `rows.length === 0` after a successful `list()` |
| Error | The error in `#status`, the old rows kept | `catch` around every `list()` and write |
| Read-only | The rows, no add form, a `notice` | `await db.<collection>.can('create')` is false |
| Busy | The button disabled with a spinner, "Saving…" in `#status` | Disable the form's buttons and set `aria-busy="true"` until the write ends; the template's `busy` |
| Signed out | The sign-in form, nothing from the last person | Empty the lists, the user, the status and the token field |

Clear `#status` after a successful load. Refresh on the Refresh button and
when the tab becomes visible again (`visibilitychange`), so other
people's writes show up.

## Accessibility

- Every field has a visible `<label for>`. Placeholder text is not a
  label.
- Tie help and error text to the field with `aria-describedby`, and set
  `aria-invalid="true"` on a field with an error.
- Use real `button` elements for actions and `a` for links. Buttons that
  are not the form's submit button get `type="button"`.
- An icon-only or repeated button ("Delete" on every row) gets an
  `aria-label` that names the row.
- Keep the focus ring. Move focus to the first field after sign-in and
  back to the field after an add.
- Messages go in `#status` (`role="status"`), so screen readers read them.
- Tables get `th scope="col"` and a caption, even a visually hidden one.
- Color is never the only signal: an error also has text, a state also
  has a word.

## Color and spacing

Do:

- Use the variables. One accent color for the primary action and links.
- Use `danger` only for destructive actions and errors.
- Leave space: `card`, `list` and `toolbar` already space their
  children.
- Keep text in the column; long names wrap.

Don't:

- Inline `style` attributes, `!important`, fixed pixel widths, or a
  second stylesheet.
- Gray text lighter than `--muted`, text on photos, or color that only
  works in one theme.
- Several primary buttons in one form. One `button`, the rest
  `secondary`.
- Remove focus outlines or animate anything the person did not cause.

## Pick a look

`DESIGN.md` at the root of the app is its look: colors, type, radii and
spacing in its front matter, and the rules in its text. `app/style.css`
implements it: each key under `colors` is the CSS variable of the same
name (`accent` is `--accent`), `dark-colors` the same variables in dark
mode, `rounded.md` and `rounded.sm` are `--radius` and `--radius-small`.
Change both together, never one alone.

The template ships a calm default. When the person names a site whose
look they like ("make it look like Linear"), or asks for a style ("dark
and technical", "warm and friendly"), start from one of the 134 DESIGN.md
files in [VoltAgent/awesome-design-md](https://github.com/VoltAgent/awesome-design-md)
(MIT). Each one describes the look of a public website. Use this commit
of the collection, so the files do not change under you:

```sh
look=$(mktemp -d)
gh api "repos/VoltAgent/awesome-design-md/contents/design-md?ref=7bbe41f49bf73c902d5825b4374976c3be3f3f62" --jq '.[].name'
gh api "repos/VoltAgent/awesome-design-md/contents/design-md/<name>/DESIGN.md?ref=7bbe41f49bf73c902d5825b4374976c3be3f3f62" -H "Accept: application/vnd.github.raw" > "$look/source.md"
```

The first command lists the names (`linear.app`, `notion`, `stripe`,
`vercel`, ...). Pick the closest to what the person asked, or show them
three and let them choose. Read `$look/source.md`, then rewrite the
app's `DESIGN.md`:

1. Keep its front matter keys. Fill them from the source:

   | Source token (names vary) | `DESIGN.md` key |
   |---|---|
   | `canvas`, `background`, `page` | `bg` |
   | `surface`, `surface-1`, `card` | `surface` |
   | `ink`, `text`, `foreground` | `text` |
   | `ink-muted`, `ink-subtle`, `text-secondary` | `muted` |
   | `hairline`, `border`, `divider` | `border` |
   | a stronger border, `hairline-strong` | `field-border` |
   | `primary`, `accent`, `brand` | `accent` and `focus` |
   | `primary-hover` | `accent-hover` |
   | `on-primary` | `on-accent` |
   | `error`, `danger`, `semantic-error` | `danger` |
   | `success`, `semantic-success` | `success` |
   | `rounded.sm` and `rounded.md` (or `xs` and `md`) | `rounded.sm` and `rounded.md` |

   Derive what the source lacks: `tint` is `accent` at 10 to 15 percent
   opacity, `skeleton` sits between `surface` and `border`.
2. Most sources have one theme. Put it in the matching block (`colors`
   for light, `dark-colors` for dark) and derive the other with the same
   accent and the same contrast. If the person wants the app only dark or
   only light, put the same values in both and set `color-scheme` in
   `:root` of `style.css` to that one.
3. Fonts: no web fonts. Use the system stack, or a system serif
   (`Charter, Georgia, serif`) or mono stack when the source's type is
   serif or mono. Take its weights, sizes and letter spacing.
4. Under the front matter, write a `source:` line with the URL of the
   file you used and "MIT, VoltAgent/awesome-design-md", then the
   source's overview, its button, card and input rules and its do and
   don't list, in your own short words. Leave out what a team tool does
   not have: hero sections, pricing tables, footers, photography,
   marketing copy.
5. Copy the values into the `:root` block and the
   `@media (prefers-color-scheme: dark)` block of `app/style.css`. Change
   the rules below them only to match the source's shapes (button radius,
   card border, field height); keep every class name.
6. Check contrast in both themes and fix every pair under its limit:

```sh
node -e "
const css = require('fs').readFileSync('app/style.css', 'utf8')
const block = (start) => css.slice(css.indexOf(start), css.indexOf('}', css.indexOf(start)))
const tokens = (text) => Object.fromEntries([...text.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/g)].map((m) => [m[1], m[2]]))
const light = tokens(block(':root {'))
const themes = { light, dark: { ...light, ...tokens(block('@media (prefers-color-scheme: dark)')) } }
const lum = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0)
const ratio = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05)
const pairs = [['text', 'bg', 4.5], ['text', 'surface', 4.5], ['muted', 'surface', 4.5], ['on-accent', 'accent', 4.5], ['on-danger', 'danger', 4.5], ['accent', 'surface', 4.5], ['field-border', 'surface', 3], ['field-border', 'bg', 3]]
let bad = 0
for (const [name, t] of Object.entries(themes)) for (const [a, b, min] of pairs) { const r = ratio(t[a], t[b]); if (r < min) { bad++; console.log(name, a, 'on', b, r.toFixed(2), '< ' + min) } }
console.log(bad ? bad + ' pairs too low' : 'contrast ok'); process.exit(bad ? 1 : 0)
"
```

It must print `contrast ok`. Brand palettes often fail on muted text or
light accents; darken or lighten the value until it passes.

Never take a brand's logo, name, wordmark, icons, illustrations,
screenshots or font files, and never make the app look like that
company's own product or say it is theirs. Take the feel, not the
identity.

## Before you show the person

Go through this list, then [html.md](html.md) "Check your work":

1. Contrast: body text and buttons meet WCAG AA (4.5:1) in both themes,
   and field edges (`--field-border`) 3:1 against `--surface` and `--bg`.
   If you changed a color, check it.
2. Phone: at 375px wide nothing scrolls sideways except a `scroll`
   table, and buttons are big enough to tap.
3. Keyboard only: Tab reaches every field and button in order, the focus
   ring shows, Enter submits forms.
4. Dark mode: switch the system to dark; everything is readable.
5. Long text: a 39-character login and a 200-character reason wrap
   inside their row.
6. Rows: the screen works with 0, 1 and many rows (a hundred).
7. States: loading, empty, error, read-only and signed out each look
   right, and a double click on a button writes once.
