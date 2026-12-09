import type { ReactNode } from "react";

const shapes = {
  inbox: (
    <>
      <path d="M4 4h16l2 9v5a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-5l2-9Z" />
      <path d="M2 13h6l1.5 3h5l1.5-3h6" />
    </>
  ),
  box: (
    <>
      <path d="M12 22 3 17V7l9-5 9 5v10l-9 5Z" />
      <path d="m3 7 9 5 9-5M12 12v10M7.5 4.5l9 5" />
    </>
  ),
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path
        d="m10 2-.8 2.5a8 8 0 0 0-1.6.9L5 5l-2 3.5L4.8 10a8 8 0 0 0 0 2L3 13.5 5 17l2.6-.4a8 8 0 0 0 1.6.9L10 20h4l.8-2.5a8 8 0 0 0 1.6-.9l2.6.4 2-3.5-1.8-1.5a8 8 0 0 0 0-2L21 8.5 19 5l-2.6.4a8 8 0 0 0-1.6-.9L14 2Z"
        transform="translate(0 1)"
      />
    </>
  ),
  right: <path d="m9 18 6-6-6-6" />,
  arrow: <path d="M4 12h15m-6-6 6 6-6 6" />,
  external: (
    <>
      <path d="M13 5h6v6m0-6-8 8" />
      <path d="M19 13v5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5" />
    </>
  ),
  refresh: (
    <>
      <path d="M20 7v5h-5M4 17v-5h5" />
      <path d="M5.2 8a7.5 7.5 0 0 1 12.4-2L20 9M4 15l2.4 3A7.5 7.5 0 0 0 18.8 16" />
    </>
  ),
  chat: (
    <path d="M21 11.5a8.6 8.6 0 0 1-9 8.5 10 10 0 0 1-3.7-.7L3 21l1.6-4.8A8 8 0 0 1 3 11.5 8.6 8.6 0 0 1 12 3a8.6 8.6 0 0 1 9 8.5Z" />
  ),
  chats: (
    <>
      <path d="M17 7h1a3 3 0 0 1 3 3v9l-3.5-2H12a3 3 0 0 1-3-3v-1" />
      <path d="M3 7a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v4a3 3 0 0 1-3 3H7l-4 2Z" />
    </>
  ),
  mail: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m4 7 8 6 8-6" />
    </>
  ),
  search: (
    <>
      <circle cx="10.8" cy="10.8" r="5.8" />
      <path d="m15 15 4.2 4.2" />
    </>
  ),
  replyArrow: <path d="m9 6-5 5 5 5m-5-5h10a5 5 0 0 1 5 5v2" />,
  check: <path d="m5 12 4 4L19 6" />,
  doubleCheck: (
    <>
      <path d="m3 12 4 4L17 6m-5 10L22 6" />
    </>
  ),
  link: (
    <>
      <path d="m10 14 4-4m-5.5 6.5-1 1a3.5 3.5 0 1 1-5-5l3-3a3.5 3.5 0 0 1 5 0m3 5a3.5 3.5 0 0 0 5 0l3-3a3.5 3.5 0 1 0-5-5l-1 1" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5m0-8h.01" />
    </>
  ),
  close: <path d="m6 6 12 12M18 6 6 18" />,
  copy: (
    <>
      <rect x="8" y="8" width="12" height="12" rx="2" />
      <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8" r="3" />
      <path d="M5 20v-1a7 7 0 0 1 14 0v1" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export function Icon({ name, size = 20, className }: { name: keyof typeof shapes; size?: number; className?: string }) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {shapes[name]}
    </svg>
  );
}
