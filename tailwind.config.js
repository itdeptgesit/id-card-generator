/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ['selector', '[data-fuji-theme="dark"]'],
  corePlugins: {
    // Disable Tailwind v3 unlayered preflight so it cannot override @fujiui/react layered styles
    preflight: false,
  },
  content: [
    './index.html',
    './src/**/*.{js,ts,jsx,tsx}',
  ],
  theme: {
    container: {
      center: true,
      padding: '1rem',
      screens: {
        '2xl': '1400px',
      },
    },
    extend: {
      colors: {
        border: 'var(--fuji-border)',
        input: 'var(--fuji-border-strong)',
        ring: 'var(--fuji-focus-ring)',
        background: 'var(--fuji-background)',
        foreground: 'var(--fuji-foreground)',
        primary: {
          DEFAULT: 'var(--fuji-contained-default)',
          foreground: 'var(--fuji-default-foreground)',
        },
        secondary: {
          DEFAULT: 'var(--fuji-surface-subtle)',
          foreground: 'var(--fuji-foreground)',
        },
        destructive: {
          DEFAULT: 'var(--fuji-fire)',
          foreground: 'var(--fuji-fire-foreground)',
        },
        muted: {
          DEFAULT: 'var(--fuji-surface-subtle)',
          foreground: 'var(--fuji-foreground-muted)',
        },
        accent: {
          DEFAULT: 'var(--fuji-surface-raised)',
          foreground: 'var(--fuji-foreground)',
        },
        popover: {
          DEFAULT: 'var(--fuji-surface-overlay)',
          foreground: 'var(--fuji-foreground)',
        },
        card: {
          DEFAULT: 'var(--fuji-surface)',
          foreground: 'var(--fuji-foreground)',
        },
      },
      borderRadius: {
        lg: 'var(--fuji-radius-panel)',
        md: 'var(--fuji-radius-control)',
        sm: 'var(--fuji-radius-item)',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        display: ['Outfit', 'Inter', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
