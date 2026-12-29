"use client";

import { useId, useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { text } from "@/lib/text";

const SHOWN = 50;

export type SearchPickerOption = {
  id: string;
  title: string;
  subtitle?: string;
  detail?: string;
};

export function SearchPicker({
  label,
  placeholder,
  options,
  empty,
  onPick,
}: {
  label: string;
  placeholder: string;
  options: SearchPickerOption[];
  empty: string;
  onPick: (id: string) => void;
}) {
  const inputId = useId();
  const [query, setQuery] = useState("");
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return options;
    return options.filter((option) =>
      [option.title, option.subtitle, option.detail]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(needle),
    );
  }, [options, query]);

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <label className="text-sm font-medium" htmlFor={inputId}>
        {label}
      </label>
      <Input
        id={inputId}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={placeholder}
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        className="h-12 text-base"
      />
      {filtered.length === 0 ? (
        <p className="rounded-xl border border-dashed px-4 py-6 text-sm text-muted-foreground">
          {empty}
        </p>
      ) : (
        <ul className="flex min-w-0 flex-col gap-2">
          {filtered.slice(0, SHOWN).map((option) => (
            <li key={option.id} className="min-w-0">
              <button
                type="button"
                onClick={() => onPick(option.id)}
                className="flex min-h-14 w-full min-w-0 flex-col items-start justify-center rounded-xl border bg-card px-4 py-3 text-left hover:bg-muted focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <span className="w-full text-base font-medium break-words">
                  {option.title}
                </span>
                {option.subtitle ? (
                  <span className="w-full text-sm break-words text-muted-foreground">
                    {option.subtitle}
                  </span>
                ) : null}
                {option.detail ? (
                  <span className="w-full text-sm break-words">{option.detail}</span>
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      )}
      {filtered.length > SHOWN ? (
        <p className="text-sm text-muted-foreground">
          {text.move.morePicks(filtered.length - SHOWN)}
        </p>
      ) : null}
    </div>
  );
}
