import type { Config } from 'tailwindcss';

// Los colores son variables CSS (app/globals.css) para que el modo claro solo cambie las variables.
const v = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;
const scale = (prefix: string, steps: number[]) => Object.fromEntries(steps.map((n) => [n, v(`${prefix}${n}`)]));
const display = ['"Inter Tight"', 'Inter', 'system-ui', 'sans-serif'];

export default {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}', './lib/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        slate: scale('s', [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950]),
        emerald: scale('ok', [200, 300, 400, 500, 800, 900, 950]),
        red: scale('bad', [200, 300, 400, 500, 800, 900, 950]),
        amber: scale('warn', [200, 300, 400, 500, 700, 950]),
        gold: '#C9A86A',          // fondo de botones: igual en ambos modos
        ink: '#09090B',           // texto sobre dorado
        accent: v('accent'),      // dorado legible como texto en cada modo
      },
      fontFamily: { sans: ['Inter', 'system-ui', 'sans-serif'], display, mono: display },
      borderRadius: { DEFAULT: '0', sm: '0', md: '0', lg: '0', xl: '0', '2xl': '0' }, // esquinas rectas de la marca
    },
  },
  plugins: [],
} satisfies Config;
