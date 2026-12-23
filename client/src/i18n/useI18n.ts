import { useContext } from "react";
import { LanguageContext, type LanguageValue } from "./LanguageContext";

/** The language being read, its direction and its dictionary. */
export function useI18n(): LanguageValue {
  return useContext(LanguageContext);
}
