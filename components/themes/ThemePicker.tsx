"use client";

/**
 * Seletor de tema (Fase 8): embutidos e personalizados da igreja num
 * campo só, com opção de herdar. Usado no padrão global, na música, no
 * culto e no item do plano — a prioridade item > música > culto >
 * padrão é resolvida em lib/theme-studio.ts.
 */

import { Select } from "@/components/ui";
import { allThemes } from "@/lib/theme-studio";
import type { CustomTheme } from "@/lib/types";

export function ThemePicker({
  label,
  value,
  onChange,
  customThemes,
  inheritLabel,
  hint,
  wrapperClassName,
}: {
  label: string;
  /** Id do tema selecionado; undefined = herdar. */
  value: string | undefined;
  onChange: (themeId: string | undefined) => void;
  customThemes: readonly CustomTheme[];
  /** Rótulo da opção "herdar"; ausente = seleção obrigatória. */
  inheritLabel?: string;
  hint?: string;
  wrapperClassName?: string;
}) {
  const themes = allThemes(customThemes);
  const known = value !== undefined && themes.some((theme) => theme.id === value);
  const churchThemes = themes.filter((theme) => !theme.builtin);
  return (
    <Select
      label={label}
      hint={hint}
      wrapperClassName={wrapperClassName}
      value={value ?? ""}
      onChange={(event) =>
        onChange(event.target.value === "" ? undefined : event.target.value)
      }
    >
      {inheritLabel && <option value="">{inheritLabel}</option>}
      {!known && value !== undefined && (
        <option value={value}>Tema excluído (herda o próximo nível)</option>
      )}
      <optgroup label="Temas de fábrica">
        {themes.filter((theme) => theme.builtin).map((theme) => (
          <option key={theme.id} value={theme.id}>
            {theme.name}
          </option>
        ))}
      </optgroup>
      {churchThemes.length > 0 && (
        <optgroup label="Temas da igreja">
          {churchThemes.map((theme) => (
            <option key={theme.id} value={theme.id}>
              {theme.name}
            </option>
          ))}
        </optgroup>
      )}
    </Select>
  );
}
