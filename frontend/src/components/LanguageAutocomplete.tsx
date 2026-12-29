import { useEffect, useMemo, useRef, useState } from 'react'
import type { ClipboardEvent, KeyboardEvent } from 'react'
import { flushSync } from 'react-dom'
import { ChevronIcon, CloseIcon } from './Icons'
import { LANGUAGE_COUNT, findLanguage, suggestLanguages } from '../languages'

// Each language costs extra GitHub searches; the API enforces the same limit.
export const MAX_LANGUAGES = 5

interface Props { value: string[]; onChange: (value: string[]) => void }

export default function LanguageAutocomplete({ value, onChange }: Props) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  // -1 means nothing is highlighted, so Enter in an untouched field never adds a language by surprise.
  const [active, setActive] = useState(-1)
  const input = useRef<HTMLInputElement>(null)
  const pressing = useRef(false)
  const full = value.length >= MAX_LANGUAGES
  const options = useMemo(() => full ? [] : suggestLanguages(query).filter(option => !value.includes(option.name)), [full, query, value])
  const typed = query.trim()
  const known = findLanguage(typed)

  useEffect(() => {
    if (open && active >= 0) document.getElementById(`language-option-${active}`)?.scrollIntoView({ block: 'nearest' })
  }, [active, open])

  useEffect(() => {
    const down = () => { pressing.current = true }
    const up = () => { pressing.current = false }
    window.addEventListener('mousedown', down, true); window.addEventListener('mouseup', up, true)
    window.addEventListener('dragend', up, true) // A drag ends without mouseup.
    return () => { window.removeEventListener('mousedown', down, true); window.removeEventListener('mouseup', up, true); window.removeEventListener('dragend', up, true) }
  }, [])

  const close = () => { setQuery(''); setOpen(false); setActive(-1) }
  const add = (language: string) => { onChange([...value, language]); close(); input.current?.focus() }
  const remove = (language: string) => { onChange(value.filter(item => item !== language)); input.current?.focus() }
  const type = (text: string) => {
    // A typed comma or a pasted list adds every language it names and leaves the rest to correct.
    const parts = text.split(',')
    const names = parts.length > 1 ? parts.map(findLanguage) : []
    const next = [...new Set([...value, ...names.filter(name => name !== undefined)])].slice(0, MAX_LANGUAGES)
    const rest = parts.length > 1 ? parts.filter((_, i) => !names[i]).map(part => part.trim()).filter(Boolean).join(' ') : text
    if (next.length > value.length) onChange(next)
    setQuery(rest); setOpen(true)
    // Retyping a chosen language must not offer the next best match to Enter.
    setActive(rest.trim() && !next.includes(findLanguage(rest) ?? '') ? 0 : -1)
  }
  // Leaving the box keeps a language that was typed in full but not picked from the list.
  const leave = () => {
    const finish = () => { if (known && !full && !value.includes(known)) onChange([...value, known]); close() }
    if (!pressing.current) { finish(); return }
    // A new language can push the page down. While the mouse button is down that would move the target away and lose the click.
    setOpen(false)
    let done = false
    const once = () => { if (!done) { done = true; flushSync(finish) } }
    window.addEventListener('click', once, { capture: true, once: true })
    const released = () => setTimeout(() => { window.removeEventListener('click', once, true); once() })
    window.addEventListener('mouseup', released, { capture: true, once: true })
    window.addEventListener('dragend', released, { capture: true, once: true })
  }
  const paste = (e: ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData('text')
    if (/[\n\t;]/.test(text.trim())) { e.preventDefault(); type(`${query},${text.replace(/[\r\n\t;]+/g, ',')}`) }
  }
  const keyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return
    if (e.key === 'Escape') { e.preventDefault(); close() }
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && options.length) {
      e.preventDefault()
      setOpen(true)
      setActive(e.key === 'ArrowDown' ? (active + 1) % options.length : active <= 0 ? options.length - 1 : active - 1)
    }
    if (e.key === 'Enter' && open && (query || active >= 0)) { e.preventDefault(); if (options[active]) add(options[active].name) }
    if (e.key === 'Backspace' && !e.repeat && !query && value.length) onChange(value.slice(0, -1))
  }

  return (
    <div className="languages">
      <label htmlFor="languages">Written in<span className="visually-hidden"> these languages</span></label>
      <div className="combobox">
        <input
          ref={input} id="languages" autoComplete="off" value={query}
          placeholder={value.length ? 'Add another' : 'Any language'}
          onChange={e => type(e.target.value)}
          onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onBlur={leave} onKeyDown={keyDown} onPaste={paste}
          role="combobox" aria-expanded={open} aria-controls={open && options.length ? 'language-options' : undefined} aria-autocomplete="list"
          aria-activedescendant={open && options[active] ? `language-option-${active}` : undefined}
        />
        <ChevronIcon />
        {open && <div className="options" onMouseDown={e => e.preventDefault()}>
          {options.length > 0 && <ul id="language-options" role="listbox" tabIndex={-1} aria-label="Programming languages">
            {options.map(({ name, via }, i) => <li id={`language-option-${i}`} key={name} role="option" aria-selected={i === active} onMouseMove={() => setActive(i)} onClick={() => add(name)}>{name}{via && <> <small>{via}</small></>}</li>)}
          </ul>}
          {full ? <p role="status">You can choose up to {MAX_LANGUAGES} languages.</p>
            : !typed ? <p>Type to find any of {LANGUAGE_COUNT} languages.</p>
              : known && value.includes(known) ? <p role="status">{known} is already added.</p>
                : !options.length && <p role="status">No language called “{typed}”. If it’s a topic, put it in the box above.</p>}
        </div>}
      </div>
      {value.length > 0 && <ul className="chips">
        {value.map(language => <li key={language}>
          <button type="button" aria-label={`Remove ${language}`} onClick={() => remove(language)}>{language}<CloseIcon /></button>
        </li>)}
      </ul>}
    </div>
  )
}
