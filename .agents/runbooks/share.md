# Share: give people access to the app

Use this when the person wants teammates to use the app, or wants to
change or check who has access. Access to the app is access to the
GitHub repo; there is no user list in the app.

Run every command inside the project folder, so `gh` fills in `{owner}`
and `{repo}` from the `origin` remote. Follow the marks and rules in
[new-app.md](new-app.md) ("How to follow this runbook"). Never remove anyone's access
unless the person asked for exactly that.

## What each permission lets someone do

| GitHub permission | API value | In the app |
|---|---|---|
| Read | `pull` | Sign in and see every row. Every write fails |
| Write | `push` | Sign in, see, add, change and delete any row the collection rules allow |
| Maintain | `maintain` | Same as write, plus what the collection rules keep for maintainers |
| Admin | `admin` | Everything: repo settings, every rule, and the only role that can change the app, deploy it and sync its jobs once [new-app.md](new-app.md) step 17 protected the branches |

By default anyone with write can change any row; git history shows who
did what. A collection can keep creating, changing or deleting rows for
the row's creator, maintainers or admins ([data.md](data.md), "Who can
change a row"). GitHub cannot block such a push, so the validate
workflow reverts it seconds later.

On a public repo every GitHub account can read: anyone can sign in and
see every row. Read access only matters on a private repo.

Apps with roles (only leads approve, only the organizer closes a vote):
give the leads the Maintain role and set the rule on the collection,
for example `create: 'maintain'` (`.agents/recipes.md`, "Approval by a
role"). Maintain exists only in an organization repo; on a personal repo
only the owner is above write: move the repo to an organization
(step 7). Tell the person what the rule does and does not stop.

The branch rulesets from [new-app.md](new-app.md) step 17 let only repo
admins push `main` and `gh-pages`, so only admins can change the rules,
the app or the site. Check they exist with
`gh api repos/{owner}/{repo}/rulesets --jq '.[].name'`; on a private
repo they need a paid plan. Rulesets exempt roles and teams, not single
people: to let the leads deploy too, make them a team and add it to the
bypass list of "RepoStack app code" (repo Settings, Rules, Rulesets).

## Ask the person first

1. Who: GitHub usernames, or the name of a team in the organization.
2. For each: read (look only) or write (look and change)? If the app
   keeps something for maintainers (a `'maintain'` rule in
   `app/repostack.config.js`), also: who gets maintain?

## Steps

### 1. See who owns the repo

Run:

```sh
gh repo view --json owner,isInOrganization
```

`isInOrganization` decides the next step:

- `true`: steps 2 to 4 apply. Read and write both work.
- `false` (a personal account): every collaborator gets write; GitHub
  has no read-only collaborator on a personal repo. If the person wants
  read-only users or leads with more rights than writers, tell them,
  and suggest moving the repo to an organization (step 7). Then skip
  step 3.

### 2. Add a person [ask in guided]

Organization repo, read or write:

```sh
gh api --method PUT repos/{owner}/{repo}/collaborators/<login> -f permission=pull
gh api --method PUT repos/{owner}/{repo}/collaborators/<login> -f permission=push
```

Personal repo (always write):

```sh
gh api --method PUT repos/{owner}/{repo}/collaborators/<login>
```

Check:

```sh
gh api repos/{owner}/{repo}/invitations --jq '.[] | .invitee.login + " " + .permissions'
gh api repos/{owner}/{repo}/collaborators/<login>/permission --jq .permission
```

A new person appears in the invitations list until they accept: GitHub
sends them an email and a notification, and they must click "Accept
invitation". After that the second command prints `read` or `write`.
Organization members are added at once, with no invitation. GitHub
allows 50 invitations per repo per day.

### 3. Add a team [ask in guided]

Only for organization repos.

Run:

```sh
gh api orgs/{owner}/teams --jq '.[].slug'
```

Pick the team's slug from the list, then give it read or write:

```sh
gh api --method PUT orgs/{owner}/teams/<team-slug>/repos/{owner}/{repo} -f permission=pull
gh api --method PUT orgs/{owner}/teams/<team-slug>/repos/{owner}/{repo} -f permission=push
```

For a team of leads that a `'maintain'` rule is for, use
`-f permission=maintain` instead. A single person in an organization
repo gets maintain the same way in step 2.

Check:

```sh
gh api orgs/{owner}/teams/<team-slug>/repos/{owner}/{repo} -H "Accept: application/vnd.github.v3.repository+json" --jq .role_name
```

Expect `read`, `write` or `maintain`.

### 4. Tell each new user how to sign in [always ask]

Get the site URL.

Run:

```sh
gh api repos/{owner}/{repo}/pages --jq .html_url
```

For an organization repo, also make the token link:

```sh
node --input-type=module -e "import { tokenSetupUrl } from './app/repostack.js'; console.log(tokenSetupUrl({ owner: process.argv[1], repo: process.argv[2] }))" <owner> <app-name>
```

Give the person this message to send, filled in:

> You now have access to `<app-name>`: `<site URL>`.
> 1. Accept the GitHub invitation if you got one.
> 2. Create a sign-in token: `<token link>`. Under "Repository access"
>    choose "Only select repositories" and pick `<app-name>`. Generate
>    it and copy it.
> 3. Open the site, paste the token, click "Sign in".

Send this step 2 instead to everyone on a personal-account repo, and to
anyone who got an invitation to an organization repo (an outside
collaborator, not a member). A fine-grained token can only reach repos
of its own account or of organizations the person belongs to. Use
`public_repo` in the link when the repo is public and `repo` when it is
private. An organization can forbid classic tokens; then make the person
a member instead:

> 2. Create a classic token:
>    `https://github.com/settings/tokens/new?scopes=public_repo&description=<app-name>`.
>    Keep the ticked scope, click "Generate token" and copy it. It can
>    reach your other repos too, so keep it private.

### 5. List who has access

Run:

```sh
gh api repos/{owner}/{repo}/collaborators --jq '.[] | .login + " " + .role_name'
gh api repos/{owner}/{repo}/invitations --jq '.[] | .invitee.login + " " + .permissions'
```

The first list includes people with access through a team or the
organization. The second shows invitations not yet accepted.

### 6. Change or remove access [always ask]

To change a permission, run step 2 or 3 again with the new value. To
remove a person, only when the person explicitly asked for it:

```sh
gh api --method DELETE repos/{owner}/{repo}/collaborators/<login>
```

Check: step 5 no longer lists them. Removing someone also deletes their
forks of the repo; say so before running it.

### 7. Move the app to an organization [always ask]

For read-only users, or leads with the Maintain role. Ask the person
which organization, and get a clear yes: the repo, its issues and its
history move; the site address changes; everyone signs in again.

Check first:

```sh
gh repo view --json viewerPermission --jq .viewerPermission
gh api user/memberships/orgs/<org> --jq .role
gh api orgs/<org> --jq .plan.name
gh repo view <org>/<app-name> --json name
```

Expect `ADMIN` (only a repo admin can transfer it); `admin`, or
`member` when the organization lets members create repos; and an error
from the last command (no repo of that name there yet). If the repo is private and the plan
is `free`, the site stops working after the move: GitHub Pages on a
private repo needs the Team plan. Ask the person (upgrade, or make it
public with the plain explanation from [new-app.md](new-app.md)
step 7) before going on.

Run:

```sh
gh api --method POST repos/{owner}/{repo}/transfer -f new_owner=<org>
```

The same is in the repo settings on github.com, "Transfer ownership",
if the person prefers to click. The move can take a minute.

Check:

```sh
gh repo view <org>/<app-name> --json owner,isInOrganization
```

Expect the organization and `true`. Then point this folder at the new
place and publish the site again, since its settings name the owner:

```sh
git remote set-url origin https://github.com/<org>/<app-name>.git
git fetch origin
node repostack.mjs deploy
gh api repos/{owner}/{repo}/pages --jq .status
gh api repos/{owner}/{repo}/rulesets --jq '.[].name'
```

GitHub does not redirect the old Pages address. The site is now
`https://<org>.github.io/<app-name>/` (lowercase). If the Pages command
fails, turn Pages on again with [new-app.md](new-app.md) steps 15 and
16. If the rulesets are not both listed, run new-app.md step 17 again.

Then:

- Roles: people who had access keep it; check with step 5. Give the
  leads the Maintain role, best as a team (step 3,
  `-f permission=maintain`), and give read where the person wants
  look-only users.
- Sign-in: fine-grained tokens made for the personal account no longer
  reach the repo. Send everyone the step 4 message with the new site
  address and token link; the organization may have to approve the new
  tokens. Classic tokens keep working.
- "Keep me signed in": the site now shares `<org>.github.io` with the
  organization's other Pages sites. Ask question 5 of
  [new-app.md](new-app.md) step 7 again, and hide or show the box as
  step 10 says (then [change-app.md](change-app.md) steps 5 and 6).
- Update the site address in the app's `README.md` if it names one.
