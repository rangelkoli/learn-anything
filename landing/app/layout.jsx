import "@fontsource-variable/dm-sans"
import "@fontsource/instrument-serif/400.css"
import "@fontsource/instrument-serif/400-italic.css"
import "@fontsource-variable/shantell-sans"
import "./globals.css"


export const metadata = {
  title: "Learn Anything — Your question, illustrated",
  description: "Ask any question. Learn Anything answers on a board, one idea at a time, then helps you remember it.",
}

export const viewport = { themeColor: "#faf9f3" }

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
