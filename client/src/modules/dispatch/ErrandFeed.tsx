import React, { useState } from 'react';
import { Navigation, MapPin, DollarSign, Package, CheckCircle2 } from 'lucide-react';
import { Card } from '../shared/Card';
import { Button } from '../shared/Button';
import { RunnerStatusBadge } from './RunnerStatusBadge';
import type { ErrandTask } from './types';

export interface ErrandFeedProps {
  tasks: ErrandTask[];
  isLockedBySchedule: boolean;
  onAcceptTask?: (taskId: string, collectedCodAmount: number) => void | Promise<void>;
  claimingTaskId?: string | null;
  claimError?: { taskId: string; message: string } | null;
  claimSuccess?: { taskId: string; message: string } | null;
  onUpdateStatus?: (taskId: string, newStatus: ErrandTask['status']) => void;
}

export const ErrandFeed: React.FC<ErrandFeedProps> = ({
  tasks,
  isLockedBySchedule,
  onAcceptTask,
  claimingTaskId,
  claimError,
  claimSuccess,
  onUpdateStatus,
}) => {
  const [collectedCodAmounts, setCollectedCodAmounts] = useState<Record<string, string>>({});
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});

  const handleClaim = (event: React.FormEvent<HTMLFormElement>, taskId: string) => {
    event.preventDefault();
    const rawAmount = collectedCodAmounts[taskId]?.trim() ?? '';
    let validationError = '';

    if (!rawAmount) {
      validationError = 'Collected COD amount is required.';
    } else if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(rawAmount) || !Number.isFinite(Number(rawAmount)) || Number(rawAmount) < 0) {
      validationError = 'Enter a non-negative amount with no more than two decimal places.';
    }

    if (validationError) {
      setValidationErrors((current) => ({ ...current, [taskId]: validationError }));
      return;
    }

    setValidationErrors((current) => ({ ...current, [taskId]: '' }));
    void onAcceptTask?.(taskId, Number(rawAmount));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Navigation className="w-5 h-5 text-msu-maroon" />
            Campus Errand Dispatch Feed
          </h2>
          <p className="text-xs text-slate-500">
            Real-time peer deliveries across MSU Marawi campus hubs
          </p>
        </div>

        {isLockedBySchedule && (
          <div className="bg-amber-100 text-amber-900 text-xs px-3 py-1.5 rounded-lg border border-amber-300 font-medium">
            🔒 Academic Time-Lock Active (In Class)
          </div>
        )}
      </div>

      {tasks.length === 0 ? (
        <Card className="text-center py-12 text-slate-400">
          <Package className="w-12 h-12 mx-auto mb-2 opacity-30 text-slate-500" />
          <p className="font-medium">No active errand tasks right now.</p>
          <p className="text-xs text-slate-400 mt-1">Orders placed from storefronts will appear here for dispatch.</p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {tasks.map((task) => (
            <Card key={task.id} hoverEffect className="space-y-3">
              <div className="flex items-start justify-between">
                <div>
                  <span className="text-xs font-mono text-slate-400">#{task.id}</span>
                  <h3 className="font-bold text-slate-800 text-base">{task.storeName}</h3>
                </div>
                <RunnerStatusBadge status={task.status} />
              </div>

              <div className="bg-slate-50 p-3 rounded-lg text-xs space-y-1.5 border border-slate-100">
                <div className="flex items-center gap-2 text-slate-700">
                  <MapPin className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span><strong>Pick up:</strong> {task.vendorOrigin}</span>
                </div>
                <div className="flex items-center gap-2 text-slate-700">
                  <Navigation className="w-3.5 h-3.5 text-msu-maroon shrink-0" />
                  <span><strong>Drop Zone:</strong> {task.dropZone}</span>
                </div>
                <div className="flex items-center gap-2 text-emerald-700 font-semibold pt-1 border-t border-slate-200">
                  <DollarSign className="w-3.5 h-3.5 shrink-0" />
                  <span>Courier Earning: ₱{task.convenienceFee.toFixed(2)} (Order total: ₱{task.totalAmount.toFixed(2)})</span>
                </div>
              </div>

              <div className="pt-2 space-y-2">
                <span className="text-[11px] text-slate-400">
                  Buyer: {task.buyerName}
                </span>

                {task.status === 'PENDING' && (
                  <form
                    className="space-y-2"
                    noValidate
                    onSubmit={(event) => handleClaim(event, task.id)}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-end gap-2">
                      <div className="flex-1">
                        <label
                          htmlFor={`collected-cod-${task.id}`}
                          className="mb-1 block text-xs font-medium text-slate-700"
                        >
                          Collected COD amount
                        </label>
                        <input
                          id={`collected-cod-${task.id}`}
                          name="collectedCodAmount"
                          type="text"
                          inputMode="decimal"
                          autoComplete="off"
                          required
                          value={collectedCodAmounts[task.id] ?? ''}
                          onChange={(event) => {
                            setCollectedCodAmounts((current) => ({ ...current, [task.id]: event.target.value }));
                            setValidationErrors((current) => ({ ...current, [task.id]: '' }));
                          }}
                          aria-invalid={Boolean(validationErrors[task.id])}
                          aria-describedby={validationErrors[task.id] ? `cod-error-${task.id}` : undefined}
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-msu-maroon focus:outline-none focus:ring-2 focus:ring-msu-maroon/20"
                        />
                      </div>
                      <Button
                        type="submit"
                        size="sm"
                        variant="primary"
                        disabled={isLockedBySchedule}
                        isLoading={claimingTaskId === task.id}
                      >
                        {isLockedBySchedule ? 'Locked (Class Schedule)' : claimingTaskId === task.id ? 'Claiming…' : 'Accept Errand'}
                      </Button>
                    </div>
                    {validationErrors[task.id] && (
                      <p id={`cod-error-${task.id}`} role="alert" className="text-xs text-rose-700">
                        {validationErrors[task.id]}
                      </p>
                    )}
                    {claimError?.taskId === task.id && (
                      <p role="alert" className="text-xs text-rose-700">{claimError.message}</p>
                    )}
                  </form>
                )}

                {claimSuccess?.taskId === task.id && (
                  <p role="status" className="text-xs text-emerald-700">{claimSuccess.message}</p>
                )}

                {task.status === 'ACCEPTED' && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => onUpdateStatus?.(task.id, 'PURCHASED')}
                  >
                    Mark Purchased
                  </Button>
                )}

                {task.status === 'PURCHASED' && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => onUpdateStatus?.(task.id, 'DELIVERING')}
                  >
                    Start Delivery
                  </Button>
                )}

                {task.status === 'DELIVERING' && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="border-emerald-600 text-emerald-700 hover:bg-emerald-600"
                    leftIcon={<CheckCircle2 className="w-4 h-4" />}
                    onClick={() => onUpdateStatus?.(task.id, 'COMPLETED')}
                  >
                    Verify OTP & Complete
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
};
