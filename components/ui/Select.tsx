"use client";

/** Seleção do design system, com label/dica/erro acessíveis. */

import type { Ref, SelectHTMLAttributes } from "react";
import { Field } from "./Field";
import { fieldBase, fieldError } from "./styles";

export interface SelectProps
  extends Omit<SelectHTMLAttributes<HTMLSelectElement>, "id"> {
  label?: string;
  hint?: string;
  error?: string | null;
  labelHidden?: boolean;
  wrapperClassName?: string;
  ref?: Ref<HTMLSelectElement>;
}

export function Select({
  label,
  hint,
  error,
  labelHidden,
  wrapperClassName,
  className = "",
  ref,
  children,
  ...props
}: SelectProps) {
  return (
    <Field
      label={label}
      hint={hint}
      error={error}
      labelHidden={labelHidden}
      className={wrapperClassName}
    >
      {({ id, describedBy, invalid }) => (
        <span className="relative block">
          <select
            ref={ref}
            id={id}
            aria-describedby={describedBy}
            aria-invalid={invalid || undefined}
            className={`${fieldBase} appearance-none pr-11 ${invalid ? fieldError : ""} ${className}`}
            {...props}
          >
            {children}
          </select>
          <svg
            className="pointer-events-none absolute top-1/2 right-4 h-4 w-4 -translate-y-1/2 text-texto-suave"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </span>
      )}
    </Field>
  );
}
