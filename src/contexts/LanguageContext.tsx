import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { detectLang, storeLang, t, type Lang } from "../lib/i18n";

type Ctx = {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: (key: string, vars?: Record<string, string | number>) => string;
};

const LanguageContext = createContext<Ctx | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => detectLang());

  useEffect(() => {
    storeLang(lang);
  }, [lang]);

  const setLang = (next: Lang) => setLangState(next);
  const translate = (key: string, vars?: Record<string, string | number>) => t(lang, key, vars);

  return (
    <LanguageContext.Provider value={{ lang, setLang, t: translate }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error("useLanguage must be used within LanguageProvider");
  return ctx;
}