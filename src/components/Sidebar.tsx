import type { ReactElement } from "react";
import { useLanguage } from "../contexts/LanguageContext";

export type ViewId = "library" | "online" | "playlists" | "queue" | "equalizer" | "settings";

type NavItem = {
  id: ViewId;
  icon: ReactElement;
};

const iconProps = {
  width: 18,
  height: 18,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

const NAV: NavItem[] = [
  {
    id: "library",
    icon: (
      <svg {...iconProps}>
        <path d="M9 18V5l12-2v13" />
        <circle cx="6" cy="18" r="3" />
        <circle cx="18" cy="16" r="3" />
      </svg>
    ),
  },
  {
    id: "online",
    icon: (
      <svg {...iconProps}>
        <path d="M12 3v12" />
        <path d="m7 10 5 5 5-5" />
        <path d="M4 19h16" />
      </svg>
    ),
  },
  {
    id: "playlists",
    icon: (
      <svg {...iconProps}>
        <path d="M4 6h12M4 11h12M4 16h8" />
        <path d="M18 13v7M14.5 16.5h7" />
      </svg>
    ),
  },
  {
    id: "queue",
    icon: (
      <svg {...iconProps}>
        <path d="M4 6h12M4 11h12M4 16h7" />
        <path d="m15 14 5 3-5 3z" fill="currentColor" stroke="none" />
      </svg>
    ),
  },
  {
    id: "equalizer",
    icon: (
      <svg {...iconProps}>
        <path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3" />
        <path d="M1 14h6M9 8h6M17 16h6" />
      </svg>
    ),
  },
  {
    id: "settings",
    icon: (
      <svg {...iconProps}>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 16v-4M12 8h.01" />
      </svg>
    ),
  },
];

type Props = {
  view: ViewId;
  onNavigate: (view: ViewId) => void;
};

export function Sidebar({ view, onNavigate }: Props) {
  const { t } = useLanguage();
  return (
    <aside className="sidebar">
      <div className="brand">
        <span className="brand-mark" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
        </span>
        <span className="brand-name">vemSound</span>
      </div>

      <nav className="nav">
        {NAV.map((item) => (
          <button
            key={item.id}
            type="button"
            className={view === item.id ? "nav-item active" : "nav-item"}
            onClick={() => onNavigate(item.id)}
          >
            {item.icon}
            <span>{t(`sidebar.${item.id}`)}</span>
          </button>
        ))}
      </nav>

      <div className="sidebar-foot">
        <span>{t("sidebar.freeNoAds")}</span>
        <span className="version">v0.3.7</span>
      </div>
    </aside>
  );
}
