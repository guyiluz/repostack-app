# RepoStack app

A small web app whose whole backend is this GitHub repo. The page runs on
GitHub Pages, every row is a JSON file on the `data` branch, people sign
in with a GitHub token, and background jobs run in GitHub Actions.

There is no server to rent and no database to back up, and you don't run
`npm install`. If you can push to this repo, you can use the app.

```mermaid
flowchart LR
  person([Teammate]) -- GitHub token --> page[app/ on GitHub Pages]
  page -- one commit per write --> data[(data branch<br>one JSON file per row)]
  data -- push --> actions[GitHub Actions<br>validate and jobs]
  actions -- commit --> data
```

## Start

Make your own copy with **Use this template** on GitHub, or:

```sh
gh repo create my-app --template guyiluz/repostack-app --private --clone
cd my-app
```

Then tell your AI coding agent what you want:

> Build me a team points app with RepoStack. Follow
> `.agents/runbooks/new-app.md`.

The runbook takes it from an empty copy to a live URL. The agent runs the
commands and stops only when it needs you. It asks what the app is for,
has you sign in to GitHub in the browser, and asks who gets access.

Prefer to drive yourself? You need Node.js 20 or newer, git and the
GitHub CLI.

```sh
node repostack.mjs init-data
node repostack.mjs dev
```

Open `http://127.0.0.1:5173/`. You're signed in as your GitHub account,
and anything you add lands on a local `dev-data` branch that never gets
pushed, so break things freely.

## Where everything lives

| You'd usually need | Here it is |
|---|---|
| A database | `data` branch. A row is `data/<collection>/<id>.json`, a write is a commit |
| Accounts and passwords | GitHub. Your login is your user name |
| Roles and permissions | Repo access. Read access reads, write access writes |
| An audit log and undo | `git log` and `git revert` |
| Hosting | GitHub Pages, from the `gh-pages` branch |
| A job queue and cron | GitHub Actions, one workflow per file in `functions/` |
| Schema checks | `app/repostack.config.js`. Actions reverts a push with a bad row and opens an issue |

## Files

| Path | What it is |
|---|---|
| `app/index.html`, `app/app.js`, `app/style.css` | The page. Plain HTML, CSS and JavaScript modules, no framework or build step |
| `app/repostack.config.js` | Collections and their schemas |
| `functions/*.js` | Background jobs, one per file |
| `app/repostack.js` | The RepoStack library. Don't edit it |
| `repostack.mjs` | The command line. Don't edit it |
| `.agents/` | Docs and runbooks for AI agents. People can read them too |
| `DESIGN.md` | The look: colors, type and spacing, which `app/style.css` implements. Ask your agent for another look, like a site you like; it picks one from a collection of 134 |
| `.claude/skills/` | A Claude Code skill that sends Claude to the design doc before it builds a screen |
| `AGENTS.md` | One page on how this app's code works |

## Commands

| Command | Does |
|---|---|
| `node repostack.mjs dev` | Runs the app on your machine with try-out data |
| `node repostack.mjs deploy` | Publishes `app/` to GitHub Pages |
| `node repostack.mjs rollback` | Puts the previous deploy back |
| `node repostack.mjs validate` | Checks every row against the schemas |
| `node repostack.mjs functions sync` | Writes the Actions workflows for `functions/` |

## Good for, and not for

Team tools, side projects and weekend apps: a points board, an on-call
swap list, a lunch order, a book club queue. Everyone who uses it needs a
GitHub account with access to the repo.

Look elsewhere if you need strangers to sign up, live updates, more than
a few thousand rows per collection, or private entries between people
who share the repo. Git history keeps everything forever, so never store
secrets or personal data. The full list is in `.agents/limits.md`.

## Upgrade

Ask your agent to follow `.agents/runbooks/upgrade.md`. It replaces
`repostack.mjs`, `app/repostack.js` and `.agents/` with the template's
newest copies and leaves your app alone.
