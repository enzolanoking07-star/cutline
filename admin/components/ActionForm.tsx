'use client';

import { useActionState, type ReactNode } from 'react';
import type { ActionResult } from '@/app/(dashboard)/actions';

type Action = (prev: ActionResult, form: FormData) => Promise<ActionResult>;

/**
 * Small form around a server action: hidden fields, optional reason box,
 * confirmation prompt, pending state and inline result message.
 */
export function ActionForm({
  action,
  fields,
  label,
  variant,
  reason,
  confirmText,
  children,
}: {
  action: Action;
  fields: Record<string, string>;
  label: string;
  variant?: 'primary' | 'danger' | 'ghost';
  /** Show a reason textarea; 'required' blocks empty submits. */
  reason?: 'optional' | 'required';
  confirmText?: string;
  children?: ReactNode;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form
      action={formAction}
      className="stack"
      style={{ gap: 6 }}
      onSubmit={(e) => {
        if (confirmText && !window.confirm(confirmText)) e.preventDefault();
      }}
    >
      {Object.entries(fields).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      {children}
      {reason && (
        <textarea
          name="reason"
          aria-label={`Reason for ${label.toLowerCase()}`}
          placeholder={reason === 'required' ? 'Reason (required, saved in the audit log)' : 'Note (optional)'}
          maxLength={500}
          required={reason === 'required'}
        />
      )}
      <div className="row">
        <button type="submit" className={variant} disabled={pending}>
          {pending ? 'Saving…' : label}
        </button>
        {state.error && <span className="error" role="alert">{state.error}</span>}
        {state.ok && <span className="ok" role="status">{state.ok}</span>}
      </div>
    </form>
  );
}
