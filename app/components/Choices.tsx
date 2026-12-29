"use client";

import { useId } from "react";

interface Option {
  id: string;
  label: string;
}

/** A row of words to choose one from. Real radio buttons, so arrow keys and screen readers work. */
export default function Choices({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Option[];
  value: string;
  onChange: (id: string) => void;
}) {
  const name = useId();
  return (
    <fieldset className="mt-4 flex flex-wrap gap-x-7 text-base font-semibold">
      <legend className="sr-only">{label}</legend>
      {options.map((option) => (
        <label key={option.id} className="cursor-pointer">
          <input
            type="radio"
            name={name}
            checked={value === option.id}
            onChange={() => onChange(option.id)}
            className="peer sr-only"
          />
          <span className="flex min-h-11 items-center text-muted underline-offset-[0.4em] hover:text-foreground peer-checked:text-foreground peer-checked:underline peer-checked:decoration-accent peer-checked:decoration-2 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent">
            {option.label}
          </span>
        </label>
      ))}
    </fieldset>
  );
}
