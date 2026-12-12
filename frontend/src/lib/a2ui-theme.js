const sharedTokens = {
  "--a2ui-font-family": "'Geist Variable', sans-serif",
  "--a2ui-color-accent": "var(--primary)",
  "--a2ui-color-on-accent": "var(--primary-foreground)",
  "--a2ui-color-surface": "var(--card)",
  "--a2ui-color-surface-secondary": "var(--muted)",
  "--a2ui-color-surface-elevated": "var(--card)",
  "--a2ui-color-panel": "var(--muted)",
  "--a2ui-color-control": "var(--background)",
  "--a2ui-color-text-default": "var(--foreground)",
  "--a2ui-color-text-prose": "var(--foreground)",
  "--a2ui-color-text-primary": "var(--foreground)",
  "--a2ui-color-text-secondary": "var(--muted-foreground)",
  "--a2ui-color-border-default": "var(--border)",
  "--a2ui-color-border-control": "var(--input)",
  "--a2ui-color-focus": "var(--ring)",
  "--a2ui-color-badge-secondary": "var(--secondary)",
  "--a2ui-radius-md": "var(--radius-md)",
  "--a2ui-radius-lg": "var(--radius-lg)",
  "--a2ui-radius-xl": "var(--radius-xl)",
}

export const a2uiTheme = {
  ...sharedTokens,
  dark: { ...sharedTokens },
}
