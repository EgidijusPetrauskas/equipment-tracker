"use client";

import { useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export type SearchPickerOption = {
  id: string;
  title: string;
  subtitle?: string;
  detail?: string;
  keywords?: string;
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
  const [query, setQuery] = useState("");
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return options;
    return options.filter((option) =>
      [option.title, option.subtitle, option.detail, option.keywords]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(needle),
    );
  }, [options, query]);

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <label className="text-sm font-medium" htmlFor={`picker-${label}`}>
        {label}
      </label>
      <Input
        id={`picker-${label}`}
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
          {filtered.map((option) => (
            <li key={option.id} className="min-w-0">
              <button
                type="button"
                onClick={() => onPick(option.id)}
                className={cn(
                  "flex min-h-14 w-full min-w-0 flex-col items-start rounded-xl border bg-card px-4 py-3 text-left",
                  "hover:bg-muted focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50",
                )}
              >
                <span className="w-full truncate text-base font-medium">
                  {option.title}
                </span>
                {option.subtitle ? (
                  <span className="w-full truncate text-sm text-muted-foreground">
                    {option.subtitle}
                  </span>
                ) : null}
                {option.detail ? (
                  <span className="w-full text-sm break-words text-muted-foreground">
                    {option.detail}
                  </span>
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
