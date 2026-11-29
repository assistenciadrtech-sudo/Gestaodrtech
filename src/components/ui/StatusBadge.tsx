import React from 'react';
import { OS_STATUS_LABELS } from '@/lib/format';
import type { ServiceOrderStatus } from '@/types/domain';

const OS_BADGE_MAP: Record<ServiceOrderStatus, string> = {
  open: 'bg-sky-50 text-sky-700 ring-sky-600/20',
  diagnosing: 'bg-indigo-50 text-indigo-700 ring-indigo-600/20',
  waiting_approval: 'bg-amber-50 text-amber-700 ring-amber-600/20',
  waiting_parts: 'bg-orange-50 text-orange-700 ring-orange-600/20',
  approved: 'bg-cyan-50 text-cyan-700 ring-cyan-600/20',
  in_progress: 'bg-blue-50 text-blue-700 ring-blue-600/20',
  completed: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  delivered: 'bg-teal-50 text-teal-800 ring-teal-600/20',
  canceled: 'bg-rose-50 text-rose-700 ring-rose-600/20',
};

export const OsStatusBadge: React.FC<{ status: ServiceOrderStatus }> = ({ status }) => (
  <span
    className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${
      OS_BADGE_MAP[status] || 'bg-slate-100 text-slate-700 ring-slate-300'
    }`}
  >
    {OS_STATUS_LABELS[status] || status}
  </span>
);
