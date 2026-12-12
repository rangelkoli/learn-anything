import { useEffect, useState } from 'react'

export function useLocalPreference(key, fallback) {
  const [value, setValue] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key))
      if (typeof fallback === 'string' && typeof saved === 'string') return saved
      if (Array.isArray(fallback) && Array.isArray(saved)) return saved
    } catch {
      // Storage can be unavailable in private browsing.
    }
    return fallback
  })
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value))
    } catch {
      // Keep the preference in memory when writes are blocked.
    }
  }, [key, value])
  return [value, setValue]
}
