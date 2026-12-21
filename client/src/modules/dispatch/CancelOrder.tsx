import React, { useState } from 'react';
import { Button } from '../shared/Button';

export const CANCEL_REASONS = {
  NOT_NEEDED: 'I no longer need the dispatch',
  WRONG_DETAILS: 'I entered incorrect order details',
  WRONG_LOCATION: 'I entered the wrong pickup or delivery location',
  DUPLICATE: 'I created a duplicate order',
  OTHER_ARRANGEMENTS: 'I found another service or made other arrangements',
  OTHER: 'Other',
} as const;

export type CancelReason = keyof typeof CANCEL_REASONS;

interface CancelOrderProps {
  taskId: string;
  /** Must reject (throw) when the server refuses the cancellation. */
  onCancel: (taskId: string, reason: CancelReason, note?: string) => Promise<void>;
  onCancelled: () => void;
}

export const CancelOrder: React.FC<CancelOrderProps> = ({ taskId, onCancel, onCancelled }) => {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<CancelReason | ''>('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const close = () => {
    setOpen(false);
    setReason('');
    setNote('');
    setError('');
  };

  const confirm = async () => {
    if (!reason || busy) return; // blocks double submits
    setBusy(true);
    setError('');
    try {
      await onCancel(taskId, reason, reason === 'OTHER' ? note.trim() || undefined : undefined);
      close();
      onCancelled();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not cancel the order. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        Cancel order
      </Button>
    );
  }

  return (
    <fieldset className="w-full space-y-2 text-xs text-slate-700" disabled={busy}>
      <legend className="font-semibold mb-1">Why are you cancelling?</legend>
      {(Object.keys(CANCEL_REASONS) as CancelReason[]).map((key) => (
        <label key={key} className="flex items-center gap-2">
          <input
            type="radio"
            name={`cancel-reason-${taskId}`}
            checked={reason === key}
            onChange={() => setReason(key)}
          />
          {CANCEL_REASONS[key]}
        </label>
      ))}
      {reason === 'OTHER' && (
        <textarea
          className="w-full border border-slate-300 rounded-lg p-2"
          aria-label="Explanation (optional)"
          placeholder="Explanation (optional)"
          maxLength={255}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      )}
      {error && <p role="alert" className="text-red-600">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="outline" onClick={close} disabled={busy}>
          Keep order
        </Button>
        <Button size="sm" variant="primary" onClick={confirm} disabled={!reason || busy}>
          {busy ? 'Cancelling…' : 'Confirm cancellation'}
        </Button>
      </div>
    </fieldset>
  );
};