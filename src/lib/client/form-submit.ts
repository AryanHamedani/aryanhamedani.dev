interface TurnstileGlobal {
  reset?: (widgetId?: string) => void;
}

export interface SubmitJsonFormOptions {
  endpoint: string;
  payload: unknown;
  form: HTMLFormElement;
  submitBtn: HTMLButtonElement;
  statusEl: HTMLElement;
  pendingMessage: string;
  successMessage: string;
  fallbackErrorMessage: string;
  genericErrorMessage?: string;
}

export async function submitJsonForm({
  endpoint,
  payload,
  form,
  submitBtn,
  statusEl,
  pendingMessage,
  successMessage,
  fallbackErrorMessage,
  genericErrorMessage = 'Something went wrong.',
}: SubmitJsonFormOptions): Promise<void> {
  submitBtn.disabled = true;
  statusEl.dataset.state = '';
  statusEl.textContent = pendingMessage;

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: { message?: string };
    };
    if (!res.ok || !data.ok) {
      throw new Error(data.error?.message || fallbackErrorMessage);
    }

    statusEl.dataset.state = 'ok';
    statusEl.textContent = successMessage;
    form.reset();
  } catch (err) {
    statusEl.dataset.state = 'error';
    statusEl.textContent = err instanceof Error ? err.message : genericErrorMessage;
  } finally {
    const wrapper = form.querySelector<HTMLElement>('[data-turnstile-wrapper]');
    if (wrapper) {
      const tokenInput = wrapper.querySelector<HTMLInputElement>('input[name="turnstileToken"]');
      if (tokenInput && (wrapper.dataset.siteKey ?? '').trim().length > 0) {
        tokenInput.value = '';
      }
      const widgetId = wrapper.dataset.widgetId;
      const turnstile = (window as Window & { turnstile?: TurnstileGlobal }).turnstile;
      if (widgetId) {
        turnstile?.reset?.(widgetId);
      }
    }
    submitBtn.disabled = false;
  }
}
