/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        obsidian: "#0b0e14",
        panel: "#111622",
        surface: "#171d2b",
        border: "#252e42",
        accent: "#38bdf8"
      }
    }
  },
  plugins: []
};
