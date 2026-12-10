import { ValidationError, tokenSetupUrl } from './repostack.js'

const describe = (error) =>
  error instanceof ValidationError ? error.issues.map((issue) => issue.message).join(', ') : error.message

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

const clearErrors = (form) => {
  for (const input of form.querySelectorAll('[aria-invalid]')) {
    input.removeAttribute('aria-invalid')
    form.querySelector(`#${input.id}-error`).textContent = ''
  }
}

const markErrors = (form, error) => {
  if (!(error instanceof ValidationError)) return [error.message]
  return error.issues
    .map((issue) => issue.message)
    .filter((message) => {
      const [, name, text] = /^(\w+): (.*)$/.exec(message) ?? []
      const input = name === undefined ? null : form.elements.namedItem(name)
      const slot = input?.id ? form.querySelector(`#${input.id}-error`) : null
      if (slot === null) return true
      slot.textContent = text
      input.setAttribute('aria-invalid', 'true')
      return false
    })
}

export async function start(page, connecting) {
  const signIn = page.querySelector('#sign-in')
  const account = page.querySelector('#account')
  const user = page.querySelector('#user')
  const notes = page.querySelector('#notes')
  const addNote = page.querySelector('#add-note')
  const readOnly = page.querySelector('#read-only')
  const loading = page.querySelector('#loading')
  const empty = page.querySelector('#empty')
  const list = page.querySelector('#note-list')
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
      const rows = await current.notes.list()
      if (db !== current) return
      list.replaceChildren(
        ...rows.map((row) => {
          const item = page.createElement('li')
          const text = page.createElement('span')
          const by = page.createElement('small')
          text.textContent = row.text
          by.textContent = `(${row.createdBy})`
          item.append(text, ' ', by)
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
    notes.hidden = false
    account.hidden = false
    user.textContent = session.identity.login
    loading.hidden = false
    empty.hidden = true
    const current = client.db()
    db = current
    db.subscribe(render)
    render()
    const allowed = await current.notes.can('create').catch(() => false)
    if (db !== current) return
    addNote.hidden = !allowed
    readOnly.hidden = allowed
    if (allowed) addNote.elements.text.focus()
  }

  const signedOut = () => {
    db = null
    notes.hidden = true
    account.hidden = true
    addNote.hidden = true
    readOnly.hidden = true
    user.textContent = ''
    list.replaceChildren()
    clearErrors(addNote)
    addNote.reset()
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

  addNote.addEventListener('submit', (event) => {
    event.preventDefault()
    busy(addNote, async () => {
      clearErrors(addNote)
      show('Saving…')
      try {
        await db.notes.create({ text: addNote.elements.text.value.trim() })
        addNote.reset()
        addNote.elements.text.focus()
        show('')
      } catch (error) {
        const unplaced = markErrors(addNote, error)
        show(unplaced.length > 0 ? unplaced.join(', ') : 'Not saved.')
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
