export function quickAccess(
  root: HTMLElement,
  field: string,
  scope: string,
): void;
export function quickRequest(
  form: HTMLFormElement,
): Promise<{ data: Record<string, unknown>; remember: () => void }>;
export function offerPin(
  scope: string,
  account: Record<string, unknown>,
  force?: boolean,
): Promise<undefined | { data: Record<string, unknown>; remember: () => void }>;
