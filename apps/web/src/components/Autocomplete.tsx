import { useId, useRef, useState } from 'react';

export interface AutocompleteOption {
  id: string;
  label: string;
  detail?: string;
  search?: string;
}

interface Props {
  label: string;
  value: string;
  options: AutocompleteOption[];
  onChange: (value: string) => void;
  onSelect: (option: AutocompleteOption) => void;
  maxLength: number;
  placeholder?: string;
}

export function Autocomplete({ label, value, options, onChange, onSelect, maxLength, placeholder }: Props) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [showAll, setShowAll] = useState(false);
  const query = value.trim().toLocaleLowerCase('ru');
  const matches = showAll ? options : options.filter((option) =>
    `${option.label} ${option.search ?? ''}`.toLocaleLowerCase('ru').includes(query));
  const activeIndex = active < matches.length ? active : -1;

  function select(option: AutocompleteOption) {
    onSelect(option);
    setOpen(false);
    setActive(-1);
  }

  return (
    <div className="form-group autocomplete" onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}>
      <label className="form-label" htmlFor={id}>{label}</label>
      <div className="autocomplete-control">
        <input ref={input} id={id} className="form-input" role="combobox" autoComplete="off"
          aria-expanded={open} aria-controls={id + '-list'} aria-autocomplete="list"
          aria-activedescendant={open && activeIndex >= 0 ? `${id}-option-${activeIndex}` : undefined}
          value={value} maxLength={maxLength} placeholder={placeholder}
          onFocus={() => { setOpen(true); setShowAll(false); setActive(-1); }}
          onChange={(event) => { onChange(event.target.value); setOpen(true); setShowAll(false); setActive(0); }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault();
              setOpen(true);
              const next = event.key === 'ArrowDown'
                ? (activeIndex + 1) % Math.max(matches.length, 1)
                : (activeIndex <= 0 ? matches.length - 1 : activeIndex - 1);
              setActive(next);
              document.getElementById(`${id}-option-${next}`)?.scrollIntoView?.({ block: 'nearest' });
            } else if (event.key === 'Enter' && open && activeIndex >= 0) {
              event.preventDefault();
              select(matches[activeIndex]);
            } else if (event.key === 'Escape' && open) {
              event.preventDefault();
              setOpen(false);
            }
          }} />
        <button type="button" className="btn autocomplete-toggle" aria-label={`Показать варианты: ${label}`}
          aria-expanded={open} aria-controls={id + '-list'} onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            const opening = !open;
            if (opening) input.current?.focus();
            setOpen(opening); setShowAll(true); setActive(-1);
          }}>▾</button>
      </div>
      {open && (
        <ul className="autocomplete-options" id={id + '-list'} role="listbox" aria-label={label}>
          {matches.map((option, index) => (
            <li key={option.id} id={`${id}-option-${index}`} role="option" aria-selected={index === activeIndex}
              onMouseDown={(event) => event.preventDefault()} onClick={() => select(option)}
              onMouseEnter={() => setActive(index)}>
              <span>{option.label}</span>{option.detail && <small>{option.detail}</small>}
            </li>
          ))}
          {matches.length === 0 && <li className="autocomplete-empty" role="presentation">Нет вариантов. Можно ввести вручную.</li>}
        </ul>
      )}
    </div>
  );
}
