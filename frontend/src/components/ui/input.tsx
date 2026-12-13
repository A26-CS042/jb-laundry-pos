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
    {
      className,
      wrapperClassName,
      type = 'text',
      leadingIcon,
      trailingAddon,
      error,
      helperText,
      disabled,
      ...props
    },
    ref
  ) => {
    return (
      <div className={cn('w-full', wrapperClassName)}>
        <div
          className={cn(
            'flex h-11 w-full items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 transition-all',
            'focus-within:border-brand-600 focus-within:ring-[3px] focus-within:ring-brand-100',
            error &&
              'border-rose-500 bg-rose-50/40 ring-[3px] ring-rose-100 focus-within:border-rose-600 focus-within:ring-rose-200',
            disabled && 'bg-slate-50 opacity-60 cursor-not-allowed'
          )}
        >
          {leadingIcon && (
            <span
              className={cn(
                'shrink-0 flex items-center',
                error ? 'text-rose-500' : 'text-slate-400'
              )}
            >
              {leadingIcon}
            </span>
          )}
          <input
            type={type}
            ref={ref}
            disabled={disabled}
            aria-invalid={Boolean(error) || undefined}
            className={cn(
              'w-full min-w-0 bg-transparent text-[15px] text-slate-900 placeholder:text-slate-400 focus:outline-none disabled:cursor-not-allowed',
              className
            )}
            {...props}
          />
          {trailingAddon && (
            <span
              className={cn(
                'shrink-0 text-sm font-medium select-none',
                error ? 'text-rose-600' : 'text-slate-500'
              )}
            >
              {trailingAddon}
            </span>
          )}
        </div>
        {error ? (
          <p className="text-xs text-rose-600 mt-1.5" role="alert">
            {error}
          </p>
        ) : helperText ? (
          <p className="text-xs text-slate-500 mt-1.5">{helperText}</p>
        ) : null}
      </div>
    );
  }
);

Input.displayName = 'Input';
export default Input;
