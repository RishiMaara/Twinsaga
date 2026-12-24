/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', "system-ui", "sans-serif"],
        mono: ['"JetBrains Mono"', "ui-monospace", "monospace"],
      },
      colors: {
        twiggy: {
          50: "#FFF4EE",
          100: "#FFE6D8",
          500: "#F15A24",
          600: "#D94815",
          700: "#B8380D",
        },
        cream: "#FBF8F3",
        ink: "#1C1917",
      },
    },
  },
  plugins: [],
};
