import "@fontsource-variable/gabarito"
import "@fontsource-variable/shantell-sans"
import "./globals.css"

export const metadata = {
  other: { "page-type": "saas", "site-kind": "software" },
  title: "Learn Anything — Join the early access waitlist",
  description: "Get visual explanations and short quizzes for your questions. Try a sample lesson and join the early access waitlist.",
}

export const viewport = { themeColor: "#c9dcf8" }

export default function RootLayout({ children }) {
  return (
    <html lang="en" data-type="saas">
      <body>{children}</body>
    </html>
  )
}
