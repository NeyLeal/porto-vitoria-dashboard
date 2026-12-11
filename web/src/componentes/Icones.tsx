import type { ReactNode } from 'react';

interface Props {
  className?: string;
}

function Icone({ className, children }: Props & { children: ReactNode }) {
  return (
    <svg
      className={className}
     
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

export function IconeNavio({ className }: Props) {
  return (
    <Icone className={className}>
      <path d="M12 10.189V14" />
      <path d="M12 2v3" />
      <path d="M19 13V7a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v6" />
      <path d="M19.38 20A11.6 11.6 0 0 0 21 14l-8.188-3.639a2 2 0 0 0-1.624 0L3 14a11.6 11.6 0 0 0 2.81 7.76" />
      <path d="M2 21c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1s1.2 1 2.5 1c2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1" />
    </Icone>
  );
}

export function IconeAncora({ className }: Props) {
  return (
    <Icone className={className}>
      <path d="M12 6v16" />
      <path d="m19 13 2-1a9 9 0 0 1-18 0l2 1" />
      <path d="M9 11h6" />
      <circle cx="12" cy="4" r="2" />
    </Icone>
  );
}


export function IconeRelogio({ className }: Props) {
  return (
    <Icone className={className}>
      <circle cx="12" cy="12" r="10" />
      <polyline points="12 6 12 12 16 14" />
    </Icone>
  );
}

export function IconeVisto({ className }: Props) {
  return (
    <Icone className={className}>
      <path d="M20 6 9 17l-5-5" />
    </Icone>
  );
}

export function IconeSeta({ className }: Props) {
  return (
    <Icone className={className}>
      <path d="m6 9 6 6 6-6" />
    </Icone>
  );
}

export function IconeVolume({ className }: Props) {
  return (
    <Icone className={className}>
      <path d="M3 20h18" />
      <path d="m5 20 7-13 7 13" />
      <path d="M9 14h6" />
    </Icone>
  );
}

export function IconeConteiner({ className }: Props) {
  return (
    <Icone className={className}>
      <rect x="3" y="6" width="18" height="12" rx="1" />
      <path d="M8 6v12" />
      <path d="M12 6v12" />
      <path d="M16 6v12" />
    </Icone>
  );
}

export function IconeVeiculo({ className }: Props) {
  return (
    <Icone className={className}>
      <path d="m5 11 1.5-4.5A2 2 0 0 1 8.4 5h7.2a2 2 0 0 1 1.9 1.5L19 11" />
      <rect x="3" y="11" width="18" height="6" rx="2" />
      <circle cx="7.5" cy="14" r="0.5" />
      <circle cx="16.5" cy="14" r="0.5" />
      <path d="M6 17v2" />
      <path d="M18 17v2" />
    </Icone>
  );
}
