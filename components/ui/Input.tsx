"use client";

/** Campo de texto do design system, com label/dica/erro acessíveis. */

import type { InputHTMLAttributes, Ref } from "react";
import { Field } from "./Field";
import { fieldBase, fieldError } from "./styles";

export interface InputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "id"> {
  label?: string;
  hint?: string;
  error?: string | null;
  labelHidden?: boolean;
  /** Classe do invólucro (label + campo); `className` vai para o input. */
  wrapperClassName?: string;
  ref?: Ref<HTMLInputElement>;
}

export function Input({
  label,
  hint,
  error,
  labelHidden,
  wrapperClassName,
  className = "",
  ref,
  ...props
}: InputProps) {
  return (
    <Field
      label={label}
      hint={hint}
      error={error}
      labelHidden={labelHidden}
      className={wrapperClassName}
    >
      {({ id, describedBy, invalid }) => (
        <input
          ref={ref}
          id={id}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          className={`${fieldBase} ${invalid ? fieldError : ""} ${className}`}
          {...props}
        />
      )}
    </Field>
  );
}
