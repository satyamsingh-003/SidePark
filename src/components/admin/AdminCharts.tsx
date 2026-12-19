import { useState } from 'react';
import type {
  BookingTrendGranularity,
  BookingTrendPoint,
  DistributionBucket,
} from '../../types/parking';

interface BookingTrendsChartProps {
  trends: {
    daily: BookingTrendPoint[];
    weekly: BookingTrendPoint[];
    monthly: BookingTrendPoint[];
  };
}

export function BookingTrendsChart({ trends }: BookingTrendsChartProps) {
  const [granularity, setGranularity] = useState<BookingTrendGranularity>('daily');
  const [metric, setMetric] = useState<'count' | 'value'>('count');
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const rawSeries =
    granularity === 'daily'
      ? trends.daily
      : granularity === 'weekly'
      ? trends.weekly
      : trends.monthly;

  // Keep chart viewport crisp and readable (most recent 14 buckets)
  const series = rawSeries.slice(-14);
  const maxVal = Math.max(
    1,
    ...series.map((p) => (metric === 'count' ? p.total : p.simulatedValue))
  );

  const activePoint =
    activeIndex !== null && series[activeIndex]
      ? series[activeIndex]
      : series[series.length - 1] ?? null;

  const chartWidth = 640;
  const chartHeight = 220;
  const padLeft = 42;
  const padRight = 16;
  const padTop = 18;
  const padBottom = 36;
  const plotWidth = chartWidth - padLeft - padRight;
  const plotHeight = chartHeight - padTop - padBottom;

  return (
    <div className="bg-white rounded-xl border border-[#E2E8F0] p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="font-display font-bold text-base text-[#172B4D]">
            Booking Volume &amp; Trend Timeline
          </h3>
          <p className="text-xs text-[#64748B]">
            Computed from live SidePark Share bookings (Demo Showcase spaces excluded)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Chart granularity"
            className="inline-flex items-center p-0.5 rounded-lg bg-[#F5F7FA] border border-[#E2E8F0]"
          >
            {(
              [
                { id: 'daily', label: 'Daily' },
                { id: 'weekly', label: 'Weekly' },
                { id: 'monthly', label: 'Monthly' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setGranularity(opt.id);
                  setActiveIndex(null);
                }}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md whitespace-nowrap cursor-pointer transition-colors ${
                  granularity === opt.id
                    ? 'bg-[#102A43] text-white'
                    : 'text-[#64748B] hover:text-[#172B4D]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div
            role="group"
            aria-label="Chart metric"
            className="inline-flex items-center p-0.5 rounded-lg bg-[#F5F7FA] border border-[#E2E8F0]"
          >
            <button
              type="button"
              onClick={() => setMetric('count')}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md whitespace-nowrap cursor-pointer transition-colors ${
                metric === 'count'
                  ? 'bg-[#00A99D] text-white'
                  : 'text-[#64748B] hover:text-[#172B4D]'
              }`}
            >
              Bookings
            </button>
            <button
              type="button"
              onClick={() => setMetric('value')}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md whitespace-nowrap cursor-pointer transition-colors ${
                metric === 'value'
                  ? 'bg-[#00A99D] text-white'
                  : 'text-[#64748B] hover:text-[#172B4D]'
              }`}
            >
              Demo Value (₹)
            </button>
          </div>
        </div>
      </div>

      {series.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[#E2E8F0] bg-[#F5F7FA]/60 py-10 px-4 text-center text-xs text-[#64748B]">
          No live bookings found in the selected date range. Trend points will render automatically once bookings are recorded.
        </div>
      ) : (
        <>
          <div className="w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${chartWidth} ${chartHeight}`}
              role="img"
              aria-label={`Booking ${granularity} trend chart`}
              className="w-full h-56 min-w-[460px]"
            >
              {/* Horizontal grid lines */}
              {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                const y = padTop + plotHeight * (1 - ratio);
                const val = Math.round(maxVal * ratio);
                return (
                  <g key={ratio}>
                    <line
                      x1={padLeft}
                      y1={y}
                      x2={chartWidth - padRight}
                      y2={y}
                      stroke="#E2E8F0"
                      strokeDasharray={ratio === 0 ? undefined : '3 3'}
                    />
                    <text
                      x={padLeft - 6}
                      y={y + 4}
                      textAnchor="end"
                      fill="#64748B"
                      fontSize="10"
                      fontFamily="monospace"
                    >
                      {metric === 'value' ? `₹${val}` : val}
                    </text>
                  </g>
                );
              })}

              {/* Bars */}
              {series.map((point, idx) => {
                const colWidth = plotWidth / series.length;
                const barWidth = Math.min(34, Math.max(10, colWidth * 0.56));
                const x = padLeft + idx * colWidth + (colWidth - barWidth) / 2;
                const val = metric === 'count' ? point.total : point.simulatedValue;
                const barH = Math.max(2, (val / maxVal) * plotHeight);
                const y = padTop + plotHeight - barH;
                const isSelected = activePoint?.key === point.key;

                // Stacked sub-segments when viewing booking counts
                const confirmedPortion =
                  metric === 'count' && point.total > 0
                    ? ((point.confirmed + point.completed) / point.total) * barH
                    : 0;

                return (
                  <g
                    key={point.key}
                    tabIndex={0}
                    role="button"
                    aria-label={`${point.label}: ${point.total} bookings, ₹${point.simulatedValue} simulated`}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onFocus={() => setActiveIndex(idx)}
                    onClick={() => setActiveIndex(idx)}
                    className="cursor-pointer outline-none"
                  >
                    <rect
                      x={x}
                      y={y}
                      width={barWidth}
                      height={barH}
                      rx={3}
                      fill={isSelected ? '#102A43' : '#94A3B8'}
                      opacity={metric === 'count' ? 0.35 : 0.9}
                    />
                    {metric === 'count' && confirmedPortion > 0 && (
                      <rect
                        x={x}
                        y={padTop + plotHeight - confirmedPortion}
                        width={barWidth}
                        height={confirmedPortion}
                        rx={3}
                        fill="#00A99D"
                      />
                    )}
                    <text
                      x={x + barWidth / 2}
                      y={chartHeight - 12}
                      textAnchor="middle"
                      fill={isSelected ? '#102A43' : '#64748B'}
                      fontSize="10"
                      fontWeight={isSelected ? '700' : '500'}
                    >
                      {point.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {activePoint && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E2E8F0] text-xs text-[#64748B] tabular-nums">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-semibold text-[#172B4D]">{activePoint.label}</span>
                <span>Total: {activePoint.total}</span>
                <span>·</span>
                <span className="text-[#007A71]">
                  Confirmed/Done: {activePoint.confirmed + activePoint.completed}
                </span>
                <span>·</span>
                <span>Pending: {activePoint.pending}</span>
                <span>·</span>
                <span>Cancelled: {activePoint.cancelled}</span>
                <span>·</span>
                <span>Rejected/Expired: {activePoint.rejectedOrExpired}</span>
              </div>
              <span className="font-semibold text-[#102A43]">
                Demo Value: ₹{activePoint.simulatedValue.toLocaleString('en-IN')}
              </span>
            </div>
          )}
        </>
      )}
    </div>
  );
}

interface DistributionBreakdownCardProps {
  title: string;
  subtitle?: string;
  buckets: DistributionBucket[];
  accentColorMap?: Record<string, string>;
}

const DEFAULT_COLOR_MAP: Record<string, string> = {
  confirmed: '#00A99D',
  completed: '#102A43',
  pending: '#D97706',
  pending_approval: '#D97706',
  cancelled: '#DC2626',
  rejected: '#E11D48',
  expired: '#64748B',
  approved: '#00A99D',
  paused: '#64748B',
  draft: '#94A3B8',
  available: '#00A99D',
  occupied: '#D97706',
  unknown: '#94A3B8',
  covered: '#102A43',
  open: '#00A99D',
  car: '#102A43',
  two_wheeler: '#00A99D',
  suv: '#D97706',
};

export function DistributionBreakdownCard({
  title,
  subtitle,
  buckets,
  accentColorMap = DEFAULT_COLOR_MAP,
}: DistributionBreakdownCardProps) {
  const totalCount = buckets.reduce((sum, b) => sum + b.count, 0);

  return (
    <div className="bg-white rounded-xl border border-[#E2E8F0] p-5 space-y-3">
      <div>
        <h3 className="font-display font-bold text-sm text-[#172B4D]">{title}</h3>
        {subtitle && <p className="text-[11px] text-[#64748B] mt-0.5">{subtitle}</p>}
      </div>

      {totalCount === 0 ? (
        <p className="text-xs text-[#64748B] py-4">No records available in this breakdown yet.</p>
      ) : (
        <div className="space-y-2.5">
          {buckets.map((bucket) => {
            const barColor = accentColorMap[bucket.key] ?? '#102A43';
            return (
              <div key={bucket.key} className="space-y-1">
                <div className="flex items-center justify-between text-xs tabular-nums">
                  <span className="text-[#172B4D] font-medium">{bucket.label}</span>
                  <span className="text-[#64748B]">
                    <strong className="text-[#172B4D]">{bucket.count}</strong> ({bucket.percentage}%)
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-[#F5F7FA] overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-200"
                    style={{
                      width: `${Math.max(bucket.count > 0 ? 4 : 0, bucket.percentage)}%`,
                      backgroundColor: barColor,
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
