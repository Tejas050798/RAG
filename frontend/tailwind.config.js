/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}", 
    "./**/*.jsx", // Ensure it covers your App.jsx
  ],
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: "hsl(250, 75%, 60%)", // Your primary purple color
          foreground: "hsl(0, 0%, 100%)",
        },
      },
    },
  },
  plugins: [],
}