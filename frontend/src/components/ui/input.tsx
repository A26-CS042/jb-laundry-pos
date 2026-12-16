import React from 'react';
import { cn } from '../../lib/utils';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  leadingIcon?: React.ReactNode;
  trailingAddon?: React.ReactNode;
  error?: string;
  helperText?: string;
  wrapperClassName?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  (
    { className, wrapperClassName, type = 'text', leadingIcon, trailingAddon, error, helperText, disabled, id, ...props },
    ref
  ) => {
    const generatedId = React.useId();
    const inputId = id ?? generatedId;
    const messageId = error || helperText ? `${inputId}-msg` : undefined;

    return (
      <div className={cn('w-full', wrapperClassName)}>
        <div
          className={cn(
            'flex h-11 w-full items-center gap-2 rounded-inset border border-field bg-white px-3.5',
            'transition-[border-color,box-shadow] duration-150 ease-out',
            'focus-within:border-brand-600 focus-within:shadow-[0_0_0_3px_rgba(35,100,180,0.18)]',
            error && 'border-danger bg-danger-soft/40 focus-within:border-danger focus-within:shadow-[0_0_0_3px_rgba(180,35,24,0.16)]',
            disabled && 'cursor-not-allowed bg-canvas opacity-70'
          )}
        >
          {leadingIcon && (
            <span className={cn('flex shrink-0 items-center [&_svg]:size-[18px]', error ? 'text-danger' : 'text-ink-3')}>
              {leadingIcon}
            </span>
          )}
          <input
            id={inputId}
            type={type}
            ref={ref}
            disabled={disabled}
            aria-invalid={Boolean(error) || undefined}
            aria-describedby={messageId}
            className={cn(
              // 16px di ponsel mencegah zoom otomatis iOS Safari saat input fokus.
              'w-full min-w-0 bg-transparent text-base text-ink placeholder:text-ink-3 sm:text-[15px]',
              'focus-visible:outline-none disabled:cursor-not-allowed',
              className
            )}
            {...props}
          />
          {trailingAddon && (
            <span className={cn('shrink-0 text-ui font-semibold', error ? 'text-danger' : 'text-ink-3')}>
              {trailingAddon}
            </span>
          )}
        </div>
        {error ? (
          <p id={messageId} className="mt-1.5 text-caption font-semibold text-danger" role="alert">
            {error}
          </p>
        ) : helperText ? (
          <p id={messageId} className="mt-1.5 text-caption text-ink-3">
            {helperText}
          </p>
        ) : null}
      </div>
    );
  }
);

Input.displayName = 'Input';
export default Input;
