/** What opens the phone's sidebar, and closes the iPhone app's own: two lines, the lower one shorter. */
export function SidebarIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" className={className}>
      <path d="M4 8h16M4 16h10" />
    </svg>
  );
}
