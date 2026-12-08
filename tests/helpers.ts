import { screen } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';

/** Opens a custom <Select> and picks an option by its visible label. */
export async function pick(user: UserEvent, trigger: HTMLElement, name: string | RegExp) {
  await user.click(trigger);
  await user.click(screen.getByRole('option', { name }));
}
