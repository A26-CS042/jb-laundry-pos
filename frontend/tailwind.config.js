/**
 * Token sumber: frontend/style.md (Figma "Mockup 3" diukur + turunan yang diberi label).
 * @type {import('tailwindcss').Config}
 */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  // Tailwind 3 tidak membungkus hover: dengan @media (hover: hover); tanpa ini hover "nyangkut" di layar sentuh.
  future: {
    hoverOnlyWhenSupported: true,
  },
  theme: {
    extend: {
      fontFamily: {
        sans: ['Manrope', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
      },
      colors: {
        canvas: '#F0F4F9',
        ink: {
          DEFAULT: '#06152A',
          2: '#3D4859',
          3: '#656E7B',
        },
        field: '#8A929E',
        brand: {
          50: '#F2F6FA',
          100: '#E0E9F4',
          200: '#C1D4EA',
          500: '#2F72C2',
          600: '#2364B4',
          700: '#1C5092',
          800: '#143C6F',
          ink: '#06152A',
        },
        success: { DEFAULT: '#067647', soft: '#E6F3EC' },
        warning: { DEFAULT: '#9A5B00', soft: '#FBF0DE' },
        danger: { DEFAULT: '#B42318', soft: '#FBEAE8' },
      },
      fontSize: {
        display: ['2.625rem', { lineHeight: '1.1', letterSpacing: '-0.02em' }],
        title: ['2rem', { lineHeight: '1.15', letterSpacing: '-0.015em' }],
        page: ['1.5rem', { lineHeight: '1.2', letterSpacing: '-0.01em' }],
        section: ['1rem', { lineHeight: '1.35' }],
        body: ['0.9375rem', { lineHeight: '1.5' }],
        ui: ['0.875rem', { lineHeight: '1.45' }],
        caption: ['0.75rem', { lineHeight: '1.35' }],
      },
      borderRadius: {
        surface: '20px',
        inset: '12px',
      },
      boxShadow: {
        float: '0 2px 27px 0 rgba(0, 0, 0, 0.05)',
        ring: '0 0 0 1px rgba(6, 21, 42, 0.07), 0 1px 2px -1px rgba(6, 21, 42, 0.06), 0 2px 4px 0 rgba(6, 21, 42, 0.04)',
        'ring-hover':
          '0 0 0 1px rgba(6, 21, 42, 0.1), 0 1px 2px -1px rgba(6, 21, 42, 0.08), 0 2px 4px 0 rgba(6, 21, 42, 0.06)',
        raised: '0 0 0 1px rgba(6, 21, 42, 0.07), 0 10px 30px -4px rgba(6, 21, 42, 0.1)',
        overlay: '0 0 0 1px rgba(6, 21, 42, 0.06), 0 24px 60px -8px rgba(6, 21, 42, 0.22)',
      },
      maxWidth: {
        page: '1148px',
      },
      transitionTimingFunction: {
        soft: 'cubic-bezier(0.2, 0, 0, 1)',
      },
      keyframes: {
        shimmer: {
          '100%': { transform: 'translateX(100%)' },
        },
      },
    },
  },
  plugins: [],
};
