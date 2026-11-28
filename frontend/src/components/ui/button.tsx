import React from 'react';
import { cn } from '../../lib/utils';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'success' | 'whatsapp';
  size?: 'sm' | 'md' | 'lg';
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'primary', size = 'md', type = 'button', children, disabled, ...props }, ref) => {
    const baseStyles =
      'inline-flex items-center justify-center font-semibold rounded-lg transition-all active:scale-[0.98] focus:outline-none focus:ring-2 focus:ring-offset-1 disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100';

    const variants: Record<NonNullable<ButtonProps['variant']>, string> = {
      primary: 'bg-brand-600 text-white hover:bg-brand-800 focus:ring-brand-600/30',
      secondary: 'bg-white border border-slate-300 text-slate-900 hover:bg-slate-50 focus:ring-brand-600/20',
      outline: 'bg-white border border-slate-300 text-slate-900 hover:bg-slate-50 focus:ring-brand-600/20',
      ghost: 'bg-transparent text-brand-600 hover:bg-brand-50 focus:ring-brand-600/20',
      danger: 'bg-rose-600 text-white hover:bg-rose-700 focus:ring-rose-500/30',
      success: 'bg-green-700 text-white hover:bg-green-800 focus:ring-green-600/30',
      whatsapp: 'bg-white border border-green-600 text-green-700 hover:bg-green-50 focus:ring-green-500/20',
    };

    const sizes: Record<NonNullable<ButtonProps['size']>, string> = {
      sm: 'h-9 px-3 text-[13px] gap-2',
      md: 'h-11 px-4 text-[15px] gap-2',
      lg: 'h-[52px] px-6 text-base gap-2',
    };

    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled}
        className={cn(baseStyles, variants[variant], sizes[size], className)}
        {...props}
      >
        {children}
      </button>
    );
  }
);

Button.displayName = 'Button';
export default Button;
