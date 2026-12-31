// İfadenin anime işareti. Emoji değil: her telefonda aynı görünür ve işletme rengini alır (currentColor).
export function Isaretler() {
  return (
    <span className="isaret" aria-hidden="true">
      <svg data-i="sevinc" viewBox="0 0 24 24" fill="currentColor">
        <path d="M9 4c.8 5.2 2.8 7.2 8 8-5.2.8-7.2 2.8-8 8-.8-5.2-2.8-7.2-8-8 5.2-.8 7.2-2.8 8-8Z" />
        <path d="M18 1c.4 2.6 1.4 3.6 4 4-2.6.4-3.6 1.4-4 4-.4-2.6-1.4-3.6-4-4 2.6-.4 3.6-1.4 4-4Z" />
      </svg>
      <svg data-i="uzgun" viewBox="0 0 24 24" fill="currentColor">
        <path d="M12 2c3.6 5.6 6.5 9.2 6.5 13a6.5 6.5 0 0 1-13 0c0-3.8 2.9-7.4 6.5-13Z" />
      </svg>
      <svg data-i="saskin" viewBox="0 0 24 24" fill="currentColor">
        <path d="M12 1.5c2.2 0 3.6 1.4 3.4 3.6l-1.1 9.4a2.3 2.3 0 0 1-4.6 0L8.6 5.1C8.4 2.9 9.8 1.5 12 1.5Z" />
        <circle cx="12" cy="20.5" r="2.7" />
      </svg>
      <svg data-i="kikir" viewBox="0 0 24 24" fill="currentColor">
        <ellipse cx="7" cy="18" rx="4.5" ry="3.5" transform="rotate(-20 7 18)" />
        <path d="M9.2 3.2c0-.8.8-1.4 1.6-1.1 1.2 3.2 9 3.4 9 9.2 0 1.4-.5 2.6-1.2 3.6-.3.4-.9.1-.7-.4.9-3.4-3-4.8-6.2-6V18H9.2Z" />
      </svg>
      <svg data-i="somurt" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round">
        <path d="M9 2.5C9.5 7 7 9.5 2.5 9M15 2.5C14.5 7 17 9.5 21.5 9M9 21.5C9.5 17 7 14.5 2.5 15M15 21.5C14.5 17 17 14.5 21.5 15" />
      </svg>
    </span>
  )
}
