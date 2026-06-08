/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        townsfolk: '#4a9eff',
        outsider: '#22c55e',
        minion: '#f97316',
        demon: '#ef4444',
        traveller: '#a855f7',
        fabled: '#eab308',
      },
    },
  },
  plugins: [],
}
