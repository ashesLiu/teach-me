export function Brand() {
  return (
    <svg className="brand" viewBox="0 0 32 32" width="30" height="30" aria-hidden="true">
      <path
        d="M9 3h14a7 7 0 0 1 7 7v9a7 7 0 0 1-7 7h-8l-7 4v-4.1A7 7 0 0 1 2 19v-9a7 7 0 0 1 7-7"
        fill="var(--accent)"
      />
      <path
        d="m9 16 6-6 7 7m-7-6v9"
        stroke="var(--on-accent)"
        strokeWidth="2.6"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
