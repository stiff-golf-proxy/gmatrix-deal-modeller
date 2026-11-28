import { startTransition, type FormEvent } from 'react';

/**
 * Submit a server action without React 19's automatic form reset, so a failed submission keeps
 * everything the user typed while inline errors are shown.
 */
export const submitKeepingValues = (action: (d: FormData) => void) => (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  const data = new FormData(e.currentTarget);
  startTransition(() => action(data));
};
