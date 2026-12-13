"use client";

/** Área de texto do design system (letra da música, observações). */

import type { Ref, TextareaHTMLAttributes } from "react";
import { Field } from "./Field";
import { fieldBase, fieldError } from "./styles";

export interface TextareaProps
  extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "id"> {
  label?: string;
  hint?: string;
  error?: string | null;
  labelHidden?: boolean;
  wrapperClassName?: string;
  ref?: Ref<HTMLTextAreaElement>;
}

export function Textarea({
  label,
  hint,
  error,
  labelHidden,
  wrapperClassName,
  className = "",
  ref,
  ...props
}: TextareaProps) {
  return (
    <Field
      label={label}
      hint={hint}
      error={error}
      labelHidden={labelHidden}
      className={wrapperClassName}
    >
      {({ id, describedBy, invalid }) => (
        <textarea
          ref={ref}
          id={id}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          className={`${fieldBase} leading-relaxed ${invalid ? fieldError : ""} ${className}`}
          {...props}
        />
      )}
    </Field>
  );
}
