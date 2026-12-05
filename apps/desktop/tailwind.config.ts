import type { Config } from 'tailwindcss'

export default {
  darkMode: ['class'],
  content: ['./src/renderer/index.html', './src/renderer/src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        void: '#060a15',
        abyss: '#0a0f1e',
        panel: '#111827',
        elevated: '#162035',
        hover: '#1d2940',
        stroke: '#26334d',
        'stroke-soft': '#1b263b',
        mist: '#a1a9bf',
        ghost: '#737d95',
        violet: {
          50: '#fff2ef',
          100: '#ffe1dc',
          200: '#ffc2b8',
          300: '#ff998c',
          400: '#ff7770',
          500: '#ff5a5f',
          600: '#e6414d',
          700: '#bf2f3f',
          800: '#97283a',
          900: '#45131f',
        },
        gold: '#ffc94a',
        teal: '#57e2c2',
        rose: '#ff7b8a',
        sky: '#5ad2ff',
      },
      fontFamily: {
        sans: ['Inter Variable', 'Inter', 'system-ui', 'sans-serif'],
        display: ['Space Grotesk Variable', 'Space Grotesk', 'system-ui', 'sans-serif'],
        pixel: ['Silkscreen', 'ui-monospace', 'monospace'],
        mono: ['JetBrains Mono', 'ui-monospace', 'monospace'],
      },
      boxShadow: {
        glow: '0 0 0 1px rgba(155,92,255,0.16), 0 24px 80px -32px rgba(128,56,244,0.65)',
        panel: '0 24px 60px -24px rgba(0,0,0,0.65)',
        lift: '0 20px 40px -20px rgba(0,0,0,0.8)',
      },
      backgroundImage: {
        'mesh-violet':
          'radial-gradient(circle at 15% 15%, rgba(255,90,95,0.20), transparent 38%), radial-gradient(circle at 85% 10%, rgba(90,210,255,0.12), transparent 32%), linear-gradient(135deg, #162035 0%, #0a0f1e 60%)',
      },
      keyframes: {
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' },
        },
        breathe: {
          '0%, 100%': { opacity: '0.55' },
          '50%': { opacity: '1' },
        },
        'float-in': {
          '0%': { opacity: '0', transform: 'translateY(10px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        shimmer: 'shimmer 2.4s linear infinite',
        breathe: 'breathe 3s ease-in-out infinite',
        'float-in': 'float-in 0.45s cubic-bezier(0.2, 0.8, 0.2, 1) both',
      },
    },
  },
  plugins: [],
} satisfies Config
