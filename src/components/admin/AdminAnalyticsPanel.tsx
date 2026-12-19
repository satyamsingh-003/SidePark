import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  IndianRupee,
  Info,
  MapPin,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import type {
  AdminAnalyticsBundle,
  BookingDateRangeFilter,
  PlatformInsightAlert,
} from '../../types/parking';
import { BookingTrendsChart, DistributionBreakdownCard } from './AdminCharts';

interface AdminAnalyticsPanelProps {
  analytics: AdminAnalyticsBundle | null;
  loading: boolean;
  error: string | null;
  dateRange: BookingDateRangeFilter;
  onDateRangeChange: (next: BookingDateRangeFilter) => void;
  onRefresh: () => void;
  onSaveCommission: (rate: number | null) => Promise<void>;
  geminiConfigured: boolean;
  onGenerateAiSummary: () => Promise<{
    summary: string;
    highlights: string[];
    cautionaryNote: string;
    generatedAt: string;
  }>;
}

export function AdminAnalyticsPanel({
  analytics,
  loading,
  error,
  dateRange,
  onDateRangeChange,
  onRefresh,
  onSaveCommission,
  geminiConfigured,
  onGenerateAiSummary,
}: AdminAnalyticsPanelProps) {
  const [commissionInput, setCommissionInput] = useState('');
  const [editingCommission, setEditingCommission] = useState(false);
  const [savingCommission, setSavingCommission] = useState(false);
  const [commissionNotice, setCommissionNotice] = useState<string | null>(null);

  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiSummary, setAiSummary] = useState<{
    summary: string;
    highlights: string[];
    cautionaryNote: string;
    generatedAt: string;
  } | null>(null);

  const handleSaveCommissionSubmit = async (clearRate: boolean) => {
    setCommissionNotice(null);
    setSavingCommission(true);
    try {
      if (clearRate) {
        await onSaveCommission(null);
        setCommissionInput('');
        setEditingCommission(false);
        setCommissionNotice('Platform commission cleared (now displays Not Configured).');
      } else {
        const parsed = Number(commissionInput);
        if (!Number.isFinite(parsed) || parsed < 0 || parsed > 50) {
          setCommissionNotice('Enter a valid commission rate between 0% and 50%.');
          setSavingCommission(false);
          return;
        }
        await onSaveCommission(parsed);
        setEditingCommission(false);
        setCommissionNotice(`Saved simulated commission rate: ${parsed}%.`);
      }
    } catch (err) {
      setCommissionNotice(
        err instanceof Error ? err.message : 'Unable to save commission settings.'
      );
    } finally {
      setSavingCommission(false);
    }
  };

  const handleAiInsightsClick = async () => {
    setAiBusy(true);
    setAiError(null);
    try {
      const result = await onGenerateAiSummary();
      setAiSummary(result);
    } catch (err) {
      setAiError(
        err instanceof Error ? err.message : 'Unable to generate executive summary right now.'
      );
    } finally {
      setAiBusy(false);
    }
  };

  const renderAlertTag = (severity: PlatformInsightAlert['severity']) => {
    if (severity === 'high') {
      return (
        <span className="px-2 py-0.5 rounded text-[10px] font-semibold uppercase bg-rose-50 text-rose-700 border border-rose-200 inline-flex items-center gap-1 shrink-0">
          <AlertTriangle className="w-3 h-3" />
          High Priority
        </span>
      );
    }
    if (severity === 'medium') {
      return (
        <span className="px-2 py-0.5 rounded text-[10px] font-semibold uppercase bg-amber-50 text-amber-800 border border-amber-200 inline-flex items-center gap-1 shrink-0">
          <AlertTriangle className="w-3 h-3" />
          Attention
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 rounded text-[10px] font-semibold uppercase bg-[#E6F7F5] text-[#007A71] border border-[#00A99D]/25 inline-flex items-center gap-1 shrink-0">
        <Info className="w-3 h-3" />
        Notice
      </span>
    );
  };

  return (
    <div className="space-y-5">
      {/* Analytics Header & Date Range Toolbar */}
      <div className="bg-white rounded-xl border border-[#E2E8F0] p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h2 className="font-display font-bold text-lg text-[#172B4D]">
            Platform Analytics &amp; Operational Intelligence
          </h2>
          <p className="text-xs text-[#64748B] mt-0.5 tabular-nums">
            Live Firestore metrics from Nagpur database · Last updated:{' '}
            {analytics ? new Date(analytics.generatedAt).toLocaleString() : 'Loading...'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2">
            <label htmlFor="admin-start-date" className="text-xs font-medium text-[#64748B]">
              From
            </label>
            <input
              id="admin-start-date"
              type="date"
              value={dateRange.startDate}
              onChange={(e) =>
                onDateRangeChange({ ...dateRange, startDate: e.target.value })
              }
              className="h-9 px-2.5 rounded-lg border border-[#E2E8F0] text-xs text-[#172B4D] bg-white tabular-nums"
            />
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="admin-end-date" className="text-xs font-medium text-[#64748B]">
              To
            </label>
            <input
              id="admin-end-date"
              type="date"
              value={dateRange.endDate}
              onChange={(e) =>
                onDateRangeChange({ ...dateRange, endDate: e.target.value })
              }
              className="h-9 px-2.5 rounded-lg border border-[#E2E8F0] text-xs text-[#172B4D] bg-white tabular-nums"
            />
          </div>
          {(dateRange.startDate || dateRange.endDate) && (
            <button
              type="button"
              onClick={() => onDateRangeChange({ startDate: '', endDate: '' })}
              className="h-9 px-3 rounded-lg border border-[#E2E8F0] text-xs font-semibold text-[#64748B] hover:text-[#172B4D] hover:bg-[#F5F7FA] cursor-pointer whitespace-nowrap"
            >
              Clear Dates
            </button>
          )}
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="h-9 px-4 rounded-lg bg-[#102A43] hover:bg-[#0B1F33] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{loading ? 'Refreshing...' : 'Refresh Analytics'}</span>
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center justify-between gap-3"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={onRefresh}
            className="h-8 px-3 rounded-lg bg-white border border-rose-300 text-rose-700 font-semibold cursor-pointer shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Loading skeleton */}
      {loading && !analytics && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {Array.from({ length: 10 }).map((_, idx) => (
            <div
              key={idx}
              className="h-24 rounded-xl border border-[#E2E8F0] bg-white p-4 space-y-2"
            >
              <div className="h-3 w-24 bg-slate-200 rounded" />
              <div className="h-7 w-14 bg-slate-200 rounded" />
            </div>
          ))}
        </div>
      )}

      {analytics && (
        <>
          {/* 10 Core KPI Cards */}
          <div className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              <div className="bg-white rounded-xl border border-[#E2E8F0] p-4">
                <p className="text-xs text-[#64748B]">Total Registered Users</p>
                <p className="mt-1 font-display text-2xl font-bold text-[#172B4D] tabular-nums">
                  {analytics.overview.totalRegisteredUsers}
                </p>
                <p className="text-[11px] text-[#64748B] mt-1 tabular-nums">
                  {analytics.overview.dualRoleUsers} dual-role · {analytics.overview.suspendedUsers} suspended
                </p>
              </div>

              <div className="bg-white rounded-xl border border-[#E2E8F0] p-4">
                <p className="text-xs text-[#64748B]">Active Drivers</p>
                <p className="mt-1 font-display text-2xl font-bold text-[#172B4D] tabular-nums">
                  {analytics.overview.activeDrivers}
                </p>
                <p className="text-[11px] text-[#64748B] mt-1">Unique non-suspended accounts</p>
              </div>

              <div className="bg-white rounded-xl border border-[#E2E8F0] p-4">
                <p className="text-xs text-[#64748B]">Registered Parking Owners</p>
                <p className="mt-1 font-display text-2xl font-bold text-[#007A71] tabular-nums">
                  {analytics.overview.registeredParkingOwners}
                </p>
                <p className="text-[11px] text-[#64748B] mt-1 tabular-nums">
                  {analytics.overview.pendingOwnerApplications} pending verification
                </p>
              </div>

              <div className="bg-white rounded-xl border border-[#E2E8F0] p-4">
                <p className="text-xs text-[#64748B]">Total Parking Listings</p>
                <p className="mt-1 font-display text-2xl font-bold text-[#172B4D] tabular-nums">
                  {analytics.overview.totalParkingListings}
                </p>
                <p className="text-[11px] text-[#64748B] mt-1 tabular-nums">
                  Live Firestore · +{analytics.overview.demoShowcaseListings} demo showcase
                </p>
              </div>

              <div className="bg-white rounded-xl border border-[#E2E8F0] p-4">
                <p className="text-xs text-[#64748B]">Approved Listings</p>
                <p className="mt-1 font-display text-2xl font-bold text-[#00A99D] tabular-nums">
                  {analytics.overview.approvedListings}
                </p>
                <p className="text-[11px] text-[#64748B] mt-1 tabular-nums">
                  {analytics.overview.pausedOrUnavailableListings} paused/unavailable
                </p>
              </div>

              <div className="bg-white rounded-xl border border-[#E2E8F0] p-4">
                <p className="text-xs text-[#64748B]">Pending Listing Approvals</p>
                <p className="mt-1 font-display text-2xl font-bold text-amber-600 tabular-nums">
                  {analytics.overview.pendingListingApprovals}
                </p>
                <p className="text-[11px] text-[#64748B] mt-1">Awaiting Admin verification</p>
              </div>

              <div className="bg-white rounded-xl border border-[#E2E8F0] p-4">
                <p className="text-xs text-[#64748B]">Total Booking Requests</p>
                <p className="mt-1 font-display text-2xl font-bold text-[#102A43] tabular-nums">
                  {analytics.overview.totalBookingRequests}
                </p>
                <p className="text-[11px] text-[#64748B] mt-1 tabular-nums">
                  {analytics.overview.pendingBookings} awaiting confirmation
                </p>
              </div>

              <div className="bg-white rounded-xl border border-[#E2E8F0] p-4">
                <p className="text-xs text-[#64748B]">Confirmed Bookings</p>
                <p className="mt-1 font-display text-2xl font-bold text-[#00A99D] tabular-nums">
                  {analytics.overview.confirmedBookings}
                </p>
                <p className="text-[11px] text-[#64748B] mt-1">Active verified slots</p>
              </div>

              <div className="bg-white rounded-xl border border-[#E2E8F0] p-4">
                <p className="text-xs text-[#64748B]">Cancelled Bookings</p>
                <p className="mt-1 font-display text-2xl font-bold text-rose-600 tabular-nums">
                  {analytics.overview.cancelledBookings}
                </p>
                <p className="text-[11px] text-[#64748B] mt-1 tabular-nums">
                  +{analytics.overview.rejectedBookings} rejected · {analytics.overview.expiredBookings} expired
                </p>
              </div>

              <div className="bg-white rounded-xl border border-[#E2E8F0] p-4">
                <p className="text-xs text-[#64748B]">Completed Bookings</p>
                <p className="mt-1 font-display text-2xl font-bold text-[#102A43] tabular-nums">
                  {analytics.overview.completedBookings}
                </p>
                <p className="text-[11px] text-[#64748B] mt-1">Finished reservations</p>
              </div>
            </div>
          </div>

          {/* Booking Analytics & Trend Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-8">
              <BookingTrendsChart trends={analytics.trends} />
            </div>
            <div className="lg:col-span-4">
              <DistributionBreakdownCard
                title="Booking Status Distribution"
                subtitle={`${analytics.overview.totalBookingRequests} total booking request(s) in filter`}
                buckets={analytics.bookingStatusDistribution}
              />
            </div>
          </div>

          {/* Revenue & Simulated Payment Analytics */}
          <div className="bg-white rounded-xl border border-[#E2E8F0] p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h3 className="font-display font-bold text-base text-[#172B4D] flex items-center gap-2">
                  <IndianRupee className="w-4 h-4 text-[#00A99D]" />
                  Simulated Payment &amp; Earnings Analytics
                </h3>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Rejected, cancelled, and expired bookings (₹
                  {analytics.revenue.excludedCancelledRejectedExpiredValue.toLocaleString('en-IN')}) are excluded from confirmed earnings.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-1 rounded bg-amber-50 border border-amber-300 text-amber-900 text-[11px] font-bold uppercase tracking-wide">
                  DEMO / SIMULATED FINANCIAL DATA – NOT REAL REVENUE
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setCommissionInput(
                      analytics.revenue.commissionRatePercent !== null
                        ? String(analytics.revenue.commissionRatePercent)
                        : ''
                    );
                    setEditingCommission((prev) => !prev);
                  }}
                  className="h-8 px-3 rounded-lg border border-[#E2E8F0] hover:bg-[#F5F7FA] text-xs font-semibold text-[#172B4D] cursor-pointer whitespace-nowrap"
                >
                  {editingCommission ? 'Close Commission Config' : 'Configure Commission %'}
                </button>
              </div>
            </div>

            {editingCommission && (
              <div className="p-3.5 rounded-xl bg-[#F5F7FA] border border-[#E2E8F0] flex flex-wrap items-center gap-2.5 text-xs">
                <label htmlFor="commission-rate-input" className="font-semibold text-[#172B4D]">
                  Optional Platform Commission (%)
                </label>
                <input
                  id="commission-rate-input"
                  type="number"
                  min={0}
                  max={50}
                  step={0.5}
                  value={commissionInput}
                  onChange={(e) => setCommissionInput(e.target.value)}
                  placeholder="e.g. 10 (or Clear)"
                  className="h-8 w-36 px-2.5 rounded-lg border border-[#E2E8F0] bg-white text-[#172B4D] tabular-nums"
                />
                <button
                  type="button"
                  disabled={savingCommission}
                  onClick={() => void handleSaveCommissionSubmit(false)}
                  className="h-8 px-3 rounded-lg bg-[#102A43] hover:bg-[#0B1F33] text-white font-semibold cursor-pointer disabled:opacity-60"
                >
                  {savingCommission ? 'Saving...' : 'Save Rate'}
                </button>
                <button
                  type="button"
                  disabled={savingCommission}
                  onClick={() => void handleSaveCommissionSubmit(true)}
                  className="h-8 px-3 rounded-lg border border-[#E2E8F0] bg-white text-[#64748B] hover:text-[#172B4D] font-semibold cursor-pointer disabled:opacity-60"
                >
                  Set Not Configured
                </button>
              </div>
            )}

            {commissionNotice && (
              <p className="text-xs text-[#102A43] bg-[#E6F7F5] border border-[#00A99D]/25 rounded-lg px-3 py-2">
                {commissionNotice}
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div className="p-4 rounded-xl bg-[#F5F7FA] border border-[#E2E8F0]">
                <p className="text-xs text-[#64748B]">Total Simulated Booking Value</p>
                <p className="mt-1 font-display text-xl font-bold text-[#172B4D] tabular-nums">
                  ₹{analytics.revenue.totalSimulatedBookingValue.toLocaleString('en-IN')}
                </p>
                <p className="text-[11px] text-[#64748B] mt-1">Simulated demo ledger only</p>
              </div>

              <div className="p-4 rounded-xl bg-[#F5F7FA] border border-[#E2E8F0]">
                <p className="text-xs text-[#64748B]">Simulated Paid Value</p>
                <p className="mt-1 font-display text-xl font-bold text-[#00A99D] tabular-nums">
                  ₹{analytics.revenue.simulatedPaidBookingValue.toLocaleString('en-IN')}
                </p>
                <p className="text-[11px] text-[#64748B] mt-1">Verified simulated receipts</p>
              </div>

              <div className="p-4 rounded-xl bg-[#F5F7FA] border border-[#E2E8F0]">
                <p className="text-xs text-[#64748B]">Pending Demo Payment Value</p>
                <p className="mt-1 font-display text-xl font-bold text-amber-600 tabular-nums">
                  ₹{analytics.revenue.pendingDemoPaymentValue.toLocaleString('en-IN')}
                </p>
                <p className="text-[11px] text-[#64748B] mt-1">Active unpaid reservations</p>
              </div>

              <div className="p-4 rounded-xl bg-[#F5F7FA] border border-[#E2E8F0]">
                <p className="text-xs text-[#64748B]">Estimated Platform Commission</p>
                {analytics.revenue.commissionConfigured &&
                analytics.revenue.estimatedPlatformCommission !== null ? (
                  <>
                    <p className="mt-1 font-display text-xl font-bold text-[#102A43] tabular-nums">
                      ₹{analytics.revenue.estimatedPlatformCommission.toLocaleString('en-IN')}
                    </p>
                    <p className="text-[11px] text-[#64748B] mt-1 tabular-nums">
                      Configured rate: {analytics.revenue.commissionRatePercent}% (Demo)
                    </p>
                  </>
                ) : (
                  <>
                    <p className="mt-1 font-display text-lg font-bold text-[#64748B]">
                      Not Configured
                    </p>
                    <p className="text-[11px] text-[#64748B] mt-1">
                      No commission % set in config
                    </p>
                  </>
                )}
              </div>

              <div className="p-4 rounded-xl bg-[#F5F7FA] border border-[#E2E8F0]">
                <p className="text-xs text-[#64748B]">Estimated Owner Earnings</p>
                <p className="mt-1 font-display text-xl font-bold text-[#172B4D] tabular-nums">
                  ₹{(analytics.revenue.estimatedOwnerEarnings ?? 0).toLocaleString('en-IN')}
                </p>
                <p className="text-[11px] text-[#64748B] mt-1">
                  {analytics.revenue.commissionConfigured
                    ? 'Simulated paid minus configured fee'
                    : 'Before unconfigured commission'}
                </p>
              </div>
            </div>
          </div>

          {/* Parking & Locality Analytics */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-6 bg-white rounded-xl border border-[#E2E8F0] p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display font-bold text-base text-[#172B4D] flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-[#00A99D]" />
                  Popular Nagpur Localities
                </h3>
                <span className="text-[11px] text-[#64748B] tabular-nums">
                  {analytics.parking.liveVsDemoSplit.liveCount} live ·{' '}
                  {analytics.parking.liveVsDemoSplit.demoCount} demo excluded
                </span>
              </div>

              {analytics.parking.popularLocalities.length === 0 ? (
                <p className="text-xs text-[#64748B] py-4">
                  No live listing or booking activity recorded yet.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="border-b border-[#E2E8F0] text-[#64748B]">
                      <tr>
                        <th className="py-2 pr-3">Locality</th>
                        <th className="py-2 pr-3 text-right">Listings</th>
                        <th className="py-2 pr-3 text-right">Bookings</th>
                        <th className="py-2 text-right">Demo Value</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]/60 tabular-nums">
                      {analytics.parking.popularLocalities.map((row) => (
                        <tr key={row.locality} className="hover:bg-[#F5F7FA]/60">
                          <td className="py-2 pr-3 font-medium text-[#172B4D]">{row.locality}</td>
                          <td className="py-2 pr-3 text-right text-[#64748B]">
                            {row.listingCount}
                          </td>
                          <td className="py-2 pr-3 text-right font-semibold text-[#102A43]">
                            {row.bookingCount}
                          </td>
                          <td className="py-2 text-right text-[#007A71]">
                            ₹{row.simulatedValue.toLocaleString('en-IN')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="lg:col-span-6 bg-white rounded-xl border border-[#E2E8F0] p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display font-bold text-base text-[#172B4D]">
                  Most Booked Live Listings
                </h3>
                <span className="text-[11px] text-[#64748B]">Ranked by booking activity</span>
              </div>

              {analytics.parking.topBookedListings.length === 0 ? (
                <p className="text-xs text-[#64748B] py-4">
                  No bookings placed against live listings in this date range.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="border-b border-[#E2E8F0] text-[#64748B]">
                      <tr>
                        <th className="py-2 pr-3">Parking Space</th>
                        <th className="py-2 pr-3">Locality</th>
                        <th className="py-2 pr-3 text-right">Requests</th>
                        <th className="py-2 text-right">Confirmed/Done</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]/60 tabular-nums">
                      {analytics.parking.topBookedListings.map((item) => (
                        <tr key={item.listingId} className="hover:bg-[#F5F7FA]/60">
                          <td className="py-2 pr-3 font-medium text-[#172B4D]">{item.title}</td>
                          <td className="py-2 pr-3 text-[#64748B]">{item.approxArea}</td>
                          <td className="py-2 pr-3 text-right font-semibold text-[#102A43]">
                            {item.bookingCount}
                          </td>
                          <td className="py-2 text-right text-[#007A71]">
                            {item.confirmedOrCompletedCount}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          {/* 3-Column Parking Distributions */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <DistributionBreakdownCard
              title="Vehicle Categories Supported"
              subtitle="Across live SidePark Share listings"
              buckets={analytics.parking.vehicleDistribution}
            />
            <DistributionBreakdownCard
              title="Covered vs Open Distribution"
              subtitle="Live verified & submitted bays"
              buckets={analytics.parking.coverDistribution}
            />
            <DistributionBreakdownCard
              title="Listing Availability Status"
              subtitle={analytics.parking.telemetryDisclaimer}
              buckets={analytics.parking.availabilityStatusDistribution}
            />
          </div>

          {/* Platform Insights & Optional AI Executive Summary */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 bg-white rounded-xl border border-[#E2E8F0] p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display font-bold text-base text-[#172B4D]">
                  Rule-Based Platform Insights &amp; Operational Alerts
                </h3>
                <span className="text-[11px] text-[#64748B] tabular-nums">
                  {analytics.insights.length} alert{analytics.insights.length === 1 ? '' : 's'}
                </span>
              </div>

              {analytics.insights.length === 0 ? (
                <div className="p-4 rounded-xl bg-[#E6F7F5]/60 border border-[#00A99D]/25 text-xs text-[#172B4D] flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#00A99D] shrink-0" />
                  <span>All operational queues and metrics look healthy with no active alerts.</span>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {analytics.insights.map((alert) => (
                    <div
                      key={alert.id}
                      className="p-3.5 rounded-xl border border-[#E2E8F0] bg-[#F5F7FA]/55 space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          {renderAlertTag(alert.severity)}
                          <h4 className="font-semibold text-xs text-[#172B4D]">{alert.title}</h4>
                        </div>
                        <span className="text-[11px] font-mono text-[#102A43] tabular-nums">
                          {alert.metricValue}
                        </span>
                      </div>
                      <p className="text-xs text-[#64748B] leading-relaxed">{alert.description}</p>
                      <p className="text-[11px] text-[#102A43]">
                        <strong>Action:</strong> {alert.recommendedAction}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="lg:col-span-5 bg-white rounded-xl border border-[#E2E8F0] p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display font-bold text-base text-[#172B4D] flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#00A99D]" />
                  AI Executive Summary
                </h3>
                <button
                  type="button"
                  disabled={aiBusy || !geminiConfigured}
                  onClick={() => void handleAiInsightsClick()}
                  className="h-8 px-3 rounded-lg bg-[#00A99D] hover:bg-[#008F85] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  {aiBusy ? 'Summarizing...' : 'Generate AI Summary'}
                </button>
              </div>
              <p className="text-[11px] text-[#64748B] leading-relaxed">
                Uses anonymized aggregate platform counts only (no driver PII, emails, or gate instructions leave the server).
              </p>

              {!geminiConfigured && (
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
                  Gemini API key is not configured on the server. Rule-based insights above remain active.
                </div>
              )}

              {aiError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                  {aiError}
                </div>
              )}

              {aiSummary ? (
                <div className="p-4 rounded-xl bg-[#F5F7FA] border border-[#E2E8F0] space-y-2.5 text-xs">
                  <p className="text-[#172B4D] leading-relaxed">{aiSummary.summary}</p>
                  {aiSummary.highlights.length > 0 && (
                    <ul className="list-disc pl-4 space-y-1 text-[#102A43]">
                      {aiSummary.highlights.map((h, i) => (
                        <li key={i}>{h}</li>
                      ))}
                    </ul>
                  )}
                  <p className="text-[11px] text-[#64748B] pt-1 border-t border-[#E2E8F0]">
                    {aiSummary.cautionaryNote} · {new Date(aiSummary.generatedAt).toLocaleTimeString()}
                  </p>
                </div>
              ) : (
                <p className="text-xs text-[#64748B] py-4">
                  Click &ldquo;Generate AI Summary&rdquo; to produce a grounded operational briefing from the current metrics.
                </p>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
