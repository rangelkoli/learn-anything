"use client"

import { useEffect, useRef, useState } from "react"
import { Brand } from "@/components/brand"
import { APP_URL } from "@/lib/app-url"

export function SiteHeader() {
  const [isOpen, setIsOpen] = useState(false)
  const headerRef = useRef(null)
  const close = () => setIsOpen(false)

  useEffect(() => {
    if (!isOpen) return
    const onKeyDown = event => {
      if (event.key === "Escape") close()
    }
    const onPointerDown = event => {
      if (headerRef.current && !headerRef.current.contains(event.target)) close()
    }
    addEventListener("keydown", onKeyDown)
    addEventListener("pointerdown", onPointerDown)
    return () => {
      removeEventListener("keydown", onKeyDown)
      removeEventListener("pointerdown", onPointerDown)
    }
  }, [isOpen])

  return (
    <>
      {isOpen && <div className="nav-scrim" aria-hidden="true" onClick={close} />}
      <header ref={headerRef} className="site-header">
        <Brand />
        <button
          type="button"
          className="menu-toggle"
          aria-expanded={isOpen}
          aria-controls="site-nav"
          aria-label={isOpen ? "Close menu" : "Open menu"}
          onClick={() => setIsOpen(!isOpen)}
        >
          <span /><span />
        </button>
        <nav id="site-nav" className={isOpen ? "site-nav is-open" : "site-nav"} aria-label="Main navigation">
          <a href="#lesson" onClick={close}>Try a lesson</a>
          <a href="#how-it-works" onClick={close}>How it works</a>
          <a href="#remember" onClick={close}>Revision</a>
          <a className="nav-cta" href={APP_URL} onClick={close}>Start learning</a>
        </nav>
      </header>
    </>
  )
}
