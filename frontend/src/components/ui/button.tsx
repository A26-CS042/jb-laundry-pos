import React from 'react';
import { cn } from '../../lib/utils';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'success' | 'whatsapp';
  size?: 'sm' | 'md' | 'lg';
}

// Skala tekan 0.98 adalah konvensi seluruh proyek (CLAUDE.md §4 #1); tombol nonaktif tidak ikut mengecil.
const BASE =
  'inline-flex items-center justify-center rounded-full font-semibold whitespace-nowrap ' +
  'transition-[transform,background-color,box-shadow,color] duration-150 ease-out ' +
  'enabled:active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 [&_svg]:shrink-0';

const VARIANTS: Record<NonNullable<ButtonProps['variant']>, string> = {
  primary: 'bg-brand-600 text-white hover:bg-brand-700 enabled:active:bg-brand-800',
  secondary: 'bg-white text-ink border border-transparent shadow-ring hover:shadow-ring-hover hover:bg-brand-50',
  outline: 'bg-white text-ink border border-transparent shadow-ring hover:shadow-ring-hover hover:bg-brand-50',
  ghost: 'bg-transparent text-brand-700 hover:bg-brand-100/70',
  danger: 'bg-danger text-white hover:bg-[#912018]',
  success: 'bg-success text-white hover:bg-[#055C38]',
  whatsapp: 'bg-white text-success border border-transparent shadow-ring hover:bg-success-soft',
};

const SIZES: Record<NonNullable<ButtonProps['size']>, string> = {
  sm: 'h-9 px-3.5 gap-1.5 text-[13px] [&_svg]:size-4',
  md: 'h-11 px-5 gap-2 text-[15px] [&_svg]:size-[18px]',
  lg: 'h-[52px] px-6 gap-2 text-base [&_svg]:size-5',
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'primary', size = 'md', type = 'button', children, ...props }, ref) => (
    <button ref={ref} type={type} className={cn(BASE, VARIANTS[variant], SIZES[size], className)} {...props}>
      {children}
    </button>
  )
);

Button.displayName = 'Button';
export default Button;
