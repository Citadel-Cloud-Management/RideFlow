# React / Vite / Tailwind Rules

## Component Architecture

- Functional components only — no class components
- One component per file — file name matches component name (PascalCase)
- Max 200 lines per component — extract sub-components or hooks
- Props interface defined above the component, exported if shared

```typescript
interface RideCardProps {
  readonly ride: Ride;
  readonly onCancel: (rideId: string) => void;
}

export function RideCard({ ride, onCancel }: RideCardProps) {
  // ...
}
```

## State Management (Zustand)

```typescript
import { create } from 'zustand';

interface RideStore {
  readonly activeRide: Ride | null;
  readonly setActiveRide: (ride: Ride | null) => void;
  readonly clearRide: () => void;
}

export const useRideStore = create<RideStore>((set) => ({
  activeRide: null,
  setActiveRide: (ride) => set({ activeRide: ride }),
  clearRide: () => set({ activeRide: null }),
}));
```

- One store per domain (ride, auth, driver, notification)
- Keep stores flat — no deep nesting
- Derive computed values with selectors, not stored state
- No business logic in stores — stores hold state, hooks orchestrate

## Data Fetching (TanStack Query)

```typescript
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';

export function useRide(rideId: string) {
  return useQuery({
    queryKey: ['rides', rideId],
    queryFn: () => rideApi.getById(rideId),
    staleTime: 30_000,
  });
}

export function useCancelRide() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: rideApi.cancel,
    onSuccess: (_, rideId) => {
      queryClient.invalidateQueries({ queryKey: ['rides', rideId] });
    },
  });
}
```

- All server state managed by TanStack Query — not Zustand
- Define query keys as constants in a `queryKeys.ts` file
- Set appropriate `staleTime` per resource type
- Use optimistic updates for responsive UI

## Form Validation (Zod + React Hook Form)

```typescript
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';

const signupSchema = z.object({
  email: z.string().email('Valid email required'),
  phone: z.string().regex(/^\+\d{10,15}$/, 'Valid phone required'),
  name: z.string().min(2).max(100),
});

type SignupForm = z.infer<typeof signupSchema>;
```

- Share Zod schemas between frontend and backend where possible
- Display field-level validation errors inline
- Validate on blur and on submit

## Styling (Tailwind)

- Use Tailwind utility classes — no inline `style` props
- Extract repeated patterns into component abstractions, not CSS classes
- Use `cn()` (clsx + tailwind-merge) for conditional classes
- Design tokens via `tailwind.config.ts` — colors, spacing, breakpoints
- Mobile-first responsive: default styles are mobile, use `sm:`, `md:`, `lg:` for larger

## Accessibility (WCAG 2.1 AA)

- Semantic HTML elements (`button`, `nav`, `main`, `section`, `form`)
- All interactive elements keyboard-accessible
- Color contrast minimum 4.5:1 for text
- ARIA labels on icon-only buttons and custom widgets
- Focus visible indicators on all interactive elements
- Form inputs must have associated labels
- See `accessibility.md` for full checklist

## Performance

- Code split routes with `React.lazy` and `Suspense`
- Lazy load below-fold components and modals
- Memoize expensive computations with `useMemo`
- Memoize callbacks passed to child components with `useCallback`
- Use `React.memo` for pure display components receiving complex props
- Analyze bundle with `vite-bundle-analyzer` — max 250KB initial JS

## File Organization

```
apps/web-app/<role>/src/
├── components/       # Shared UI components
├── features/         # Feature modules (ride/, payment/, auth/)
│   └── ride/
│       ├── components/
│       ├── hooks/
│       ├── api/
│       └── types.ts
├── hooks/            # Shared custom hooks
├── lib/              # Utilities, API client, config
├── pages/            # Route page components
└── stores/           # Zustand stores
```
