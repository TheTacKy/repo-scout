import { useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { CloseIcon } from './Icons'

// Each language costs extra GitHub searches; the API enforces the same limit.
export const MAX_LANGUAGES = 5

interface Props { value: string[]; onChange: (value: string[]) => void }

const languages = ['Assembly', 'Bash', 'C', 'C#', 'C++', 'Clojure', 'CSS', 'Dart', 'Elixir', 'Go', 'Groovy', 'Haskell', 'HTML', 'Java', 'JavaScript', 'Julia', 'Kotlin', 'Lua', 'Objective-C', 'PHP', 'Python', 'R', 'Ruby', 'Rust', 'Scala', 'Shell', 'SQL', 'Swift', 'TypeScript']

export default function LanguageAutocomplete({ value, onChange }: Props) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  // -1 means nothing is highlighted, so Enter in an untouched field never adds a language by surprise.
  const [active, setActive] = useState(-1)
  const input = useRef<HTMLInputElement>(null)
  const full = value.length >= MAX_LANGUAGES
  const options = useMemo(() => {
    if (full) return []
    const typed = query.trim().toLowerCase()
    // Best match first, so typing "R" offers R before Clojure.
    const rank = (language: string) => { const name = language.toLowerCase(); return name === typed ? 0 : name.startsWith(typed) ? 1 : 2 }
    return languages.filter(language => !value.includes(language) && language.toLowerCase().includes(typed)).sort((a, b) => rank(a) - rank(b))
  }, [full, query, value])

  useEffect(() => {
    if (open && active >= 0) document.getElementById(`language-option-${active}`)?.scrollIntoView({ block: 'nearest' })
  }, [active, open])

  const close = () => { setQuery(''); setOpen(false); setActive(-1) }
  const add = (language: string) => { onChange([...value, language]); close(); input.current?.focus() }
  const remove = (language: string) => { onChange(value.filter(item => item !== language)); input.current?.focus() }
  const keyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') { e.preventDefault(); close() }
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && options.length) {
      e.preventDefault()
      setOpen(true)
      setActive(e.key === 'ArrowDown' ? (active + 1) % options.length : active <= 0 ? options.length - 1 : active - 1)
    }
    if (e.key === 'Enter' && open && (query || active >= 0)) { e.preventDefault(); if (options[active]) add(options[active]) }
  }

  return (
    <div className="languages">
      <label htmlFor="languages">Written in<span className="visually-hidden"> these languages</span></label>
      {value.length > 0 && <ul className="chips">
        {value.map(language => <li key={language}>
          <button type="button" aria-label={`Remove ${language}`} onClick={() => remove(language)}>{language}<CloseIcon /></button>
        </li>)}
      </ul>}
      <div className="combobox">
        <input
          ref={input} id="languages" autoComplete="off" value={query}
          placeholder={value.length ? 'Add a language' : 'Any language'}
          onChange={e => { setQuery(e.target.value); setOpen(true); setActive(e.target.value.trim() ? 0 : -1) }}
          onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onBlur={close} onKeyDown={keyDown}
          role="combobox" aria-expanded={open} aria-controls={open ? 'language-options' : undefined} aria-autocomplete="list"
          aria-activedescendant={open && options[active] ? `language-option-${active}` : undefined}
        />
        {open && (options.length
          ? <ul id="language-options" role="listbox" tabIndex={-1} aria-label="Programming languages" className="options">
            {options.map((language, i) => <li id={`language-option-${i}`} key={language} role="option" aria-selected={i === active} onMouseEnter={() => setActive(i)} onMouseDown={e => e.preventDefault()} onClick={() => add(language)}>{language}</li>)}
          </ul>
          : <p id="language-options" role="status" className="options">{full ? `You can choose up to ${MAX_LANGUAGES} languages.` : 'No matching language.'}</p>)}
      </div>
    </div>
  )
}
