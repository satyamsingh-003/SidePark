import { useState } from 'react';
import { Download, FileSpreadsheet, History, Search } from 'lucide-react';
import type { AdminCsvReportType, AdminLog, BookingDateRangeFilter } from '../../types/parking';

interface AdminExportsAndLogsPanelProps {
  adminLogs: AdminLog[];
  dateRange: BookingDateRangeFilter;
  onDownloadCsv: (type: AdminCsvReportType) => Promise<{ filename: string; rowCount: number }>;
}

const LOGS_PAGE_SIZE = 10;

const EXPORT_ITEMS: Array<{ type: AdminCsvReportType; label: string; desc: string }> = [
  { type: 'bookings', label: 'Bookings CSV', desc: 'Sanitized schedule & status records' },
  { type: 'listings', label: 'Listings CSV', desc: 'Live spaces (excludes private gate info)' },
  { type: 'users', label: 'Users CSV', desc: 'Roles & status (masked email, no phone)' },
  { type: 'owners', label: 'Owner Performance CSV', desc: 'Aggregated owner reliability & counts' },
  { type: 'payments', label: 'Simulated Payments CSV', desc: 'Demo receipts clearly labelled' },
];

export function AdminExportsAndLogsPanel({
  adminLogs,
  dateRange,
  onDownloadCsv,
}: AdminExportsAndLogsPanelProps) {
  const [busyType, setBusyType] = useState<AdminCsvReportType | null>(null);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const [logTargetFilter, setLogTargetFilter] = useState<string>('all');
  const [logSearch, setLogSearch] = useState('');
  const [logPage, setLogPage] = useState(1);

  const handleExport = async (type: AdminCsvReportType) => {
    setBusyType(type);
    setExportError(null);
    setExportStatus(null);
    try {
      const res = await onDownloadCsv(type);
      setExportStatus(`Downloaded ${res.filename} (${res.rowCount} sanitized rows) and logged.`);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Unable to export CSV report.');
    } finally {
      setBusyType(null);
    }
  };

  const searchLower = logSearch.trim().toLowerCase();
  const filteredLogs = adminLogs.filter((log) => {
    if (logTargetFilter !== 'all' && log.targetType !== logTargetFilter) return false;
    if (!searchLower) return true;
    return `${log.action} ${log.adminEmail} ${log.targetId} ${log.details ?? ''}`
      .toLowerCase()
      .includes(searchLower);
  });

  const totalLogPages = Math.max(1, Math.ceil(filteredLogs.length / LOGS_PAGE_SIZE));
  const safeLogPage = Math.min(logPage, totalLogPages);
  const pagedLogs = filteredLogs.slice(
    (safeLogPage - 1) * LOGS_PAGE_SIZE,
    safeLogPage * LOGS_PAGE_SIZE
  );

  return (
    <div className="space-y-5">
      {/* Sanitized CSV Reports */}
      <div className="bg-white rounded-xl border border-[#E2E8F0] p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-display font-bold text-base text-[#172B4D] flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-[#00A99D]" />
              Authorized CSV Reports &amp; Exports
            </h2>
            <p className="text-xs text-[#64748B]">
              Server-verified Admin exports strip private gate instructions, passwords, tokens, and vehicle registration numbers.
              {(dateRange.startDate || dateRange.endDate) &&
                ` Date filter active: ${dateRange.startDate || 'start'} to ${dateRange.endDate || 'now'}.`}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {EXPORT_ITEMS.map((item) => (
            <button
              key={item.type}
              type="button"
              disabled={busyType !== null}
              onClick={() => void handleExport(item.type)}
              className="p-3.5 rounded-xl border border-[#E2E8F0] bg-[#F5F7FA]/70 hover:bg-[#E6F7F5]/60 hover:border-[#00A99D]/40 text-left transition-colors cursor-pointer disabled:opacity-60 flex flex-col justify-between gap-2"
            >
              <div>
                <p className="font-semibold text-xs text-[#172B4D] flex items-center justify-between gap-2">
                  <span>{item.label}</span>
                  <Download className="w-3.5 h-3.5 text-[#00A99D] shrink-0" />
                </p>
                <p className="text-[11px] text-[#64748B] mt-1">{item.desc}</p>
              </div>
              <span className="text-[11px] font-semibold text-[#102A43]">
                {busyType === item.type ? 'Generating...' : 'Download CSV'}
              </span>
            </button>
          ))}
        </div>

        {exportStatus && (
          <p className="text-xs text-[#007A71] bg-[#E6F7F5] border border-[#00A99D]/30 rounded-lg px-3 py-2">
            {exportStatus}
          </p>
        )}
        {exportError && (
          <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
            {exportError}
          </p>
        )}
      </div>

      {/* Immutable Admin Activity Audit Log */}
      <div className="bg-white rounded-xl border border-[#E2E8F0] p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="font-display font-bold text-base text-[#172B4D] flex items-center gap-2">
              <History className="w-4 h-4 text-[#00A99D]" />
              Immutable Admin Activity Audit Log ({filteredLogs.length})
            </h2>
            <p className="text-xs text-[#64748B]">
              Append-only trail of listing approvals, suspensions, user moderation, booking actions, settings updates, and CSV exports.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                aria-label="Filter audit logs"
                value={logSearch}
                onChange={(e) => {
                  setLogSearch(e.target.value);
                  setLogPage(1);
                }}
                placeholder="Search action, admin, target..."
                className="h-8 pl-8 pr-3 rounded-lg border border-[#E2E8F0] text-xs text-[#172B4D] w-48 focus:outline-none focus:ring-2 focus:ring-[#00A99D]"
              />
            </div>

            <select
              aria-label="Filter audit log category"
              value={logTargetFilter}
              onChange={(e) => {
                setLogTargetFilter(e.target.value);
                setLogPage(1);
              }}
              className="h-8 px-2.5 rounded-lg border border-[#E2E8F0] text-xs text-[#172B4D] bg-white"
            >
              <option value="all">All Categories</option>
              <option value="listing">Listings</option>
              <option value="owner_application">Owner Apps</option>
              <option value="user">Users</option>
              <option value="booking">Bookings</option>
              <option value="report">Reports</option>
              <option value="platform_settings">Settings</option>
              <option value="export">CSV Exports</option>
            </select>
          </div>
        </div>

        {pagedLogs.length === 0 ? (
          <p className="text-xs text-[#64748B] py-4">No audit events match the active filter.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="border-b border-[#E2E8F0] text-[#64748B]">
                <tr>
                  <th className="py-2 pr-3">Action</th>
                  <th className="py-2 pr-3">Category</th>
                  <th className="py-2 pr-3">Admin</th>
                  <th className="py-2 pr-3">Details</th>
                  <th className="py-2 text-right">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]/60">
                {pagedLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-[#F5F7FA]/60">
                    <td className="py-2 pr-3 font-mono text-[11px] font-semibold text-[#102A43] whitespace-nowrap">
                      {log.action}
                    </td>
                    <td className="py-2 pr-3 capitalize text-[#64748B] whitespace-nowrap">
                      {log.targetType.replace('_', ' ')}
                    </td>
                    <td className="py-2 pr-3 text-[#172B4D] whitespace-nowrap">{log.adminEmail}</td>
                    <td className="py-2 pr-3 text-[#64748B]">{log.details ?? log.targetId}</td>
                    <td className="py-2 text-right text-[#64748B] tabular-nums whitespace-nowrap">
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {totalLogPages > 1 && (
          <div className="flex items-center justify-between pt-2 border-t border-[#E2E8F0] text-xs text-[#64748B] tabular-nums">
            <span>
              Page {safeLogPage} of {totalLogPages}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safeLogPage <= 1}
                onClick={() => setLogPage((p) => Math.max(1, p - 1))}
                className="h-7 px-2.5 rounded border border-[#E2E8F0] disabled:opacity-40 hover:bg-[#F5F7FA] cursor-pointer"
              >
                Prev
              </button>
              <button
                type="button"
                disabled={safeLogPage >= totalLogPages}
                onClick={() => setLogPage((p) => Math.min(totalLogPages, p + 1))}
                className="h-7 px-2.5 rounded border border-[#E2E8F0] disabled:opacity-40 hover:bg-[#F5F7FA] cursor-pointer"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
