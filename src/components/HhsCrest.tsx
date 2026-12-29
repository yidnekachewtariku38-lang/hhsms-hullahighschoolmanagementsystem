export function HhsCrest({ className = 'w-10 h-10' }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 120" className={className} aria-label="Hulla High School Crest" role="img">
      <circle cx="60" cy="60" r="56" fill="#166534" stroke="#d97706" strokeWidth="4" />
      <circle cx="60" cy="60" r="46" fill="none" stroke="#dcfce7" strokeWidth="1.5" strokeDasharray="3 3" opacity="0.65" />
      <path d="M60 22 L88 33 V57 C88 76 74 90 60 97 C46 90 32 76 32 57 V33 Z" fill="#14532d" stroke="#f59e0b" strokeWidth="2.5" />
      <path d="M44 50 Q60 44 60 56 Q60 44 76 50 V72 Q60 66 60 76 Q60 66 44 72 Z" fill="#fef3c7" stroke="#b45309" strokeWidth="1.5" />
      <line x1="60" y1="53" x2="60" y2="75" stroke="#b45309" strokeWidth="1.5" />
      <circle cx="60" cy="39" r="5" fill="#f59e0b" />
      <path d="M60 30 L62 36 L68 36 L63 39.5 L65 45.5 L60 42 L55 45.5 L57 39.5 L52 36 L58 36 Z" fill="#fbbf24" />
      <text x="60" y="90" textAnchor="middle" fill="#fef3c7" fontSize="9.5" fontWeight="700" fontFamily="system-ui, sans-serif" letterSpacing="1.2">
        HHS
      </text>
    </svg>
  );
}
