import { clsx, ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

// Token kustom di tailwind.config.js harus didaftarkan: tanpa ini `text-ui` dianggap warna
// dan ikut terhapus saat digabung dengan `text-white`, sehingga ukuran huruf hilang diam-diam.
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      'font-size': [{ text: ['display', 'title', 'page', 'section', 'body', 'ui', 'caption'] }],
      shadow: [{ shadow: ['float', 'ring', 'ring-hover', 'raised', 'overlay'] }],
      rounded: [{ rounded: ['surface', 'inset'] }],
      'rounded-t': [{ 'rounded-t': ['surface', 'inset'] }],
    },
  },
});

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
