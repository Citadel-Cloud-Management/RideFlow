# Accessibility (WCAG 2.1 AA)

## Semantic HTML

- Use native HTML elements over custom divs: `<button>`, `<nav>`, `<main>`, `<header>`, `<footer>`, `<section>`, `<article>`, `<form>`
- One `<main>` per page
- Use heading hierarchy (`h1` > `h2` > `h3`) — never skip levels
- Use `<ul>`/`<ol>` for lists, `<table>` for tabular data
- Use `<a>` for navigation, `<button>` for actions — never use `<div onClick>`

## ARIA Labels

- Every interactive element without visible text needs `aria-label`:

```tsx
<button aria-label="Cancel ride" onClick={onCancel}>
  <XIcon />
</button>

<input aria-label="Search for destination" placeholder="Where to?" />
```

- Use `aria-describedby` for additional context (error messages, help text)
- Use `aria-live="polite"` for dynamic content updates (ride status changes, notifications)
- Use `aria-live="assertive"` only for critical alerts (payment errors, safety alerts)
- Never use `aria-hidden="true"` on focusable elements

## Keyboard Navigation

- All interactive elements reachable via Tab key
- Logical tab order follows visual layout (no positive `tabIndex` values)
- Custom components support expected keyboard patterns:
  - Buttons: Enter/Space to activate
  - Menus: Arrow keys to navigate, Escape to close
  - Modals: Tab trapped inside, Escape to close
  - Dropdowns: Arrow keys to select, Enter to confirm
- Visible focus indicators on all focusable elements — never `outline: none` without alternative

## Focus Management

```tsx
// Return focus to trigger when modal closes
function useModal() {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeModal = () => {
    setIsOpen(false);
    triggerRef.current?.focus();
  };
  return { triggerRef, closeModal };
}

// Auto-focus first input when form appears
useEffect(() => {
  inputRef.current?.focus();
}, [isFormVisible]);
```

- Move focus to modal/dialog when opened
- Return focus to trigger element when modal closes
- Move focus to error summary when form validation fails
- Announce route changes to screen readers

## Color Contrast

- Normal text: minimum 4.5:1 contrast ratio
- Large text (18px+ or 14px+ bold): minimum 3:1 contrast ratio
- UI components and graphical objects: minimum 3:1 contrast ratio
- Never rely on color alone to convey information — use icons, text, or patterns
- Test with Chrome DevTools accessibility audit

## Screen Reader Support

- Test with at least one screen reader (VoiceOver, NVDA, or JAWS)
- Images: meaningful images need `alt` text, decorative images use `alt=""`
- Icons: decorative icons use `aria-hidden="true"`, meaningful icons need `aria-label`
- Loading states: announce with `aria-live` region
- Dynamic updates (ride status, ETA): announce via `aria-live="polite"`

## Skip Links

```tsx
// First focusable element in the app
<a href="#main-content" className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:z-50 focus:bg-white focus:px-4 focus:py-2">
  Skip to main content
</a>

<main id="main-content">
  {/* Page content */}
</main>
```

## Forms

- Every input has an associated `<label>` (visible or `sr-only`)
- Required fields marked with `aria-required="true"` and visual indicator
- Error messages linked via `aria-describedby`
- Group related fields with `<fieldset>` and `<legend>`

```tsx
<div>
  <label htmlFor="pickup">Pickup location</label>
  <input id="pickup" aria-required="true" aria-describedby="pickup-error" aria-invalid={!!errors.pickup} />
  {errors.pickup && <p id="pickup-error" role="alert">{errors.pickup.message}</p>}
</div>
```

## Reduced Motion

```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
  }
}
```

- Respect `prefers-reduced-motion` for all animations
- Map-related animations (ride tracking) should still update position, but without smooth transitions
- Provide static alternatives for auto-playing content

## Testing Checklist

- [ ] All pages pass axe-core automated audit (0 violations)
- [ ] Keyboard-only navigation works for all flows
- [ ] Screen reader announces all content and state changes
- [ ] Color contrast meets 4.5:1 minimum
- [ ] Focus is visible and managed correctly
- [ ] Forms are fully accessible with error announcements
- [ ] Reduced motion preference is respected
