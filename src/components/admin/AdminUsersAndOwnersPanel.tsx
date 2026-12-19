import { useState } from 'react';
import { Eye, Search, ShieldAlert, UserCheck, Users, X } from 'lucide-react';
import type { OwnerPerformanceRow, UserProfile } from '../../types/parking';

interface AdminUsersAndOwnersPanelProps {
  currentAdminUid: string;
  users: UserProfile[];
  ownerPerformance: OwnerPerformanceRow[];
  onModerateUserStatus: (params: {
    uid: string;
    nextStatus: 'active' | 'suspended';
    reason: string;
  }) => Promise<void>;
}

const USERS_PAGE_SIZE = 8;
const OWNERS_PAGE_SIZE = 8;

export function AdminUsersAndOwnersPanel({
  currentAdminUid,
  users,
  ownerPerformance,
  onModerateUserStatus,
}: AdminUsersAndOwnersPanelProps) {
  const [userSearch, setUserSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'driver' | 'owner' | 'admin' | 'suspended'>(
    'all'
  );
  const [usersPage, setUsersPage] = useState(1);

  const [moderationTarget, setModerationTarget] = useState<{
    user: UserProfile;
    nextStatus: 'active' | 'suspended';
  } | null>(null);
  const [moderationReason, setModerationReason] = useState('');
  const [moderationBusy, setModerationBusy] = useState(false);
  const [moderationError, setModerationError] = useState<string | null>(null);

  const [ownersPage, setOwnersPage] = useState(1);
  const [inspectingOwner, setInspectingOwner] = useState<OwnerPerformanceRow | null>(null);

  const searchLower = userSearch.trim().toLowerCase();
  const filteredUsers = users.filter((u) => {
    const isAdmin = u.role === 'admin' || u.roles.includes('admin');
    const isOwner = Boolean(u.isOwner) || u.roles.includes('owner');
    const matchesRole =
      roleFilter === 'all'
        ? true
        : roleFilter === 'admin'
        ? isAdmin
        : roleFilter === 'owner'
        ? isOwner
        : roleFilter === 'suspended'
        ? u.accountStatus === 'suspended'
        : u.isDriver !== false;
    if (!matchesRole) return false;
    if (!searchLower) return true;
    return `${u.fullName} ${u.email} ${u.city ?? ''}`.toLowerCase().includes(searchLower);
  });

  const totalUserPages = Math.max(1, Math.ceil(filteredUsers.length / USERS_PAGE_SIZE));
  const safeUserPage = Math.min(usersPage, totalUserPages);
  const pagedUsers = filteredUsers.slice(
    (safeUserPage - 1) * USERS_PAGE_SIZE,
    safeUserPage * USERS_PAGE_SIZE
  );

  const totalOwnerPages = Math.max(1, Math.ceil(ownerPerformance.length / OWNERS_PAGE_SIZE));
  const safeOwnerPage = Math.min(ownersPage, totalOwnerPages);
  const pagedOwners = ownerPerformance.slice(
    (safeOwnerPage - 1) * OWNERS_PAGE_SIZE,
    safeOwnerPage * OWNERS_PAGE_SIZE
  );

  const submitUserModeration = async () => {
    if (!moderationTarget) return;
    if (moderationReason.trim().length < 5) {
      setModerationError('Please enter an explicit reason (at least 5 characters).');
      return;
    }
    setModerationBusy(true);
    setModerationError(null);
    try {
      await onModerateUserStatus({
        uid: moderationTarget.user.uid,
        nextStatus: moderationTarget.nextStatus,
        reason: moderationReason.trim(),
      });
      setModerationTarget(null);
      setModerationReason('');
    } catch (err) {
      setModerationError(
        err instanceof Error ? err.message : 'Unable to update user account status.'
      );
    } finally {
      setModerationBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* User Management & Moderation */}
      <div className="bg-white rounded-xl border border-[#E2E8F0] p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="font-display font-bold text-base text-[#172B4D] flex items-center gap-2">
              <Users className="w-4 h-4 text-[#00A99D]" />
              User Management &amp; Moderation ({filteredUsers.length})
            </h2>
            <p className="text-xs text-[#64748B]">
              Search accounts, inspect verification status, and suspend or reactivate non-Admin accounts with server-validated audit logs.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                aria-label="Search users by name or email"
                value={userSearch}
                onChange={(e) => {
                  setUserSearch(e.target.value);
                  setUsersPage(1);
                }}
                placeholder="Search name, email, city..."
                className="h-8 pl-8 pr-3 rounded-lg border border-[#E2E8F0] text-xs text-[#172B4D] w-56 focus:outline-none focus:ring-2 focus:ring-[#00A99D]"
              />
            </div>

            <div className="flex flex-wrap gap-1">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'driver', label: 'Drivers' },
                  { id: 'owner', label: 'Owners' },
                  { id: 'admin', label: 'Admins' },
                  { id: 'suspended', label: 'Suspended' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setRoleFilter(tab.id);
                    setUsersPage(1);
                  }}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold border cursor-pointer transition-colors whitespace-nowrap ${
                    roleFilter === tab.id
                      ? 'bg-[#102A43] text-white border-[#102A43]'
                      : 'bg-[#F5F7FA] text-[#64748B] border-[#E2E8F0] hover:text-[#172B4D]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {pagedUsers.length === 0 ? (
          <p className="text-xs text-[#64748B] py-4">No user accounts match the current filter.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="border-b border-[#E2E8F0] text-[#64748B]">
                <tr>
                  <th className="py-2 pr-3">Account Holder</th>
                  <th className="py-2 pr-3">Active Roles</th>
                  <th className="py-2 pr-3">Owner Verification</th>
                  <th className="py-2 pr-3">Account Status</th>
                  <th className="py-2 pr-3">Joined</th>
                  <th className="py-2 text-right">Moderation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]/60">
                {pagedUsers.map((u) => {
                  const isTargetAdmin = u.role === 'admin' || u.roles.includes('admin');
                  const isSelf = u.uid === currentAdminUid;
                  return (
                    <tr key={u.uid} className="hover:bg-[#F5F7FA]/60">
                      <td className="py-2.5 pr-3">
                        <p className="font-semibold text-[#172B4D]">{u.fullName}</p>
                        <p className="text-[11px] text-[#64748B]">
                          {u.email} · {u.city ?? 'Nagpur'}
                        </p>
                      </td>
                      <td className="py-2.5 pr-3 text-[#172B4D] capitalize">
                        {(u.roles ?? ['driver']).join(' · ')}
                      </td>
                      <td className="py-2.5 pr-3 text-[#64748B] capitalize">
                        {(u.ownerStatus ?? 'none').replace('_', ' ')}
                      </td>
                      <td className="py-2.5 pr-3">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase ${
                            u.accountStatus === 'suspended'
                              ? 'bg-rose-50 text-rose-700 border border-rose-200'
                              : u.accountStatus === 'pending_verification'
                              ? 'bg-amber-50 text-amber-800 border border-amber-200'
                              : 'bg-[#E6F7F5] text-[#007A71] border border-[#00A99D]/25'
                          }`}
                        >
                          {u.accountStatus.replace('_', ' ')}
                        </span>
                        {u.accountStatus === 'suspended' && u.suspensionReason && (
                          <p className="text-[10px] text-rose-700 mt-0.5 max-w-[200px] truncate">
                            {u.suspensionReason}
                          </p>
                        )}
                      </td>
                      <td className="py-2.5 pr-3 text-[#64748B] tabular-nums whitespace-nowrap">
                        {new Date(u.createdAt).toLocaleDateString()}
                      </td>
                      <td className="py-2.5 text-right whitespace-nowrap">
                        {isTargetAdmin || isSelf ? (
                          <span className="text-[11px] text-[#64748B]">Protected Admin</span>
                        ) : u.accountStatus === 'suspended' ? (
                          <button
                            type="button"
                            onClick={() => {
                              setModerationError(null);
                              setModerationReason('');
                              setModerationTarget({ user: u, nextStatus: 'active' });
                            }}
                            className="h-7 px-2.5 rounded-md bg-[#00A99D] hover:bg-[#008F85] text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <UserCheck className="w-3 h-3" />
                            Reactivate
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setModerationError(null);
                              setModerationReason('');
                              setModerationTarget({ user: u, nextStatus: 'suspended' });
                            }}
                            className="h-7 px-2.5 rounded-md border border-rose-300 text-rose-700 hover:bg-rose-50 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <ShieldAlert className="w-3 h-3" />
                            Suspend
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {totalUserPages > 1 && (
          <div className="flex items-center justify-between pt-2 border-t border-[#E2E8F0] text-xs text-[#64748B] tabular-nums">
            <span>
              Page {safeUserPage} of {totalUserPages} ({filteredUsers.length} users)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safeUserPage <= 1}
                onClick={() => setUsersPage((p) => Math.max(1, p - 1))}
                className="h-7 px-2.5 rounded border border-[#E2E8F0] disabled:opacity-40 hover:bg-[#F5F7FA] cursor-pointer"
              >
                Prev
              </button>
              <button
                type="button"
                disabled={safeUserPage >= totalUserPages}
                onClick={() => setUsersPage((p) => Math.min(totalUserPages, p + 1))}
                className="h-7 px-2.5 rounded border border-[#E2E8F0] disabled:opacity-40 hover:bg-[#F5F7FA] cursor-pointer"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Owner Performance Analytics */}
      <div className="bg-white rounded-xl border border-[#E2E8F0] p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-display font-bold text-base text-[#172B4D]">
              Parking Owner Performance Analytics ({ownerPerformance.length})
            </h2>
            <p className="text-xs text-[#64748B]">
              Score basis: Confirmation Rate = (Confirmed + Completed) / Total Requests. Owners with fewer than 3 bookings carry a small-sample notice.
            </p>
          </div>
        </div>

        {pagedOwners.length === 0 ? (
          <p className="text-xs text-[#64748B] py-4">No registered Parking Owners found yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="border-b border-[#E2E8F0] text-[#64748B]">
                <tr>
                  <th className="py-2 pr-3">Owner</th>
                  <th className="py-2 pr-3 text-right">Approved / Total</th>
                  <th className="py-2 pr-3 text-right">Requests</th>
                  <th className="py-2 pr-3 text-right">Confirmed + Done</th>
                  <th className="py-2 pr-3 text-right">Cancelled</th>
                  <th className="py-2 pr-3 text-right">Confirm Rate</th>
                  <th className="py-2 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]/60 tabular-nums">
                {pagedOwners.map((owner) => (
                  <tr key={owner.ownerId} className="hover:bg-[#F5F7FA]/60">
                    <td className="py-2.5 pr-3">
                      <p className="font-semibold text-[#172B4D]">{owner.ownerName}</p>
                      <p className="text-[11px] text-[#64748B]">
                        {owner.ownerStatus.replace('_', ' ')} · {owner.pendingListings} pending
                      </p>
                    </td>
                    <td className="py-2.5 pr-3 text-right text-[#172B4D]">
                      {owner.approvedListings} / {owner.totalListings}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-semibold text-[#102A43]">
                      {owner.bookingRequests}
                    </td>
                    <td className="py-2.5 pr-3 text-right text-[#007A71]">
                      {owner.confirmedCount + owner.completedCount}
                    </td>
                    <td className="py-2.5 pr-3 text-right text-rose-600">
                      {owner.cancelledCount}
                    </td>
                    <td className="py-2.5 pr-3 text-right">
                      {owner.confirmationRatePercent !== null ? (
                        <span className="font-semibold text-[#172B4D]">
                          {owner.confirmationRatePercent}%
                          {owner.smallSampleNotice ? ' (Small sample)' : ''}
                        </span>
                      ) : (
                        <span className="text-[#64748B]">No data</span>
                      )}
                    </td>
                    <td className="py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => setInspectingOwner(owner)}
                        className="text-xs font-semibold text-[#00A99D] hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {totalOwnerPages > 1 && (
          <div className="flex items-center justify-between pt-2 border-t border-[#E2E8F0] text-xs text-[#64748B] tabular-nums">
            <span>
              Page {safeOwnerPage} of {totalOwnerPages}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safeOwnerPage <= 1}
                onClick={() => setOwnersPage((p) => Math.max(1, p - 1))}
                className="h-7 px-2.5 rounded border border-[#E2E8F0] disabled:opacity-40 hover:bg-[#F5F7FA] cursor-pointer"
              >
                Prev
              </button>
              <button
                type="button"
                disabled={safeOwnerPage >= totalOwnerPages}
                onClick={() => setOwnersPage((p) => Math.min(totalOwnerPages, p + 1))}
                className="h-7 px-2.5 rounded border border-[#E2E8F0] disabled:opacity-40 hover:bg-[#F5F7FA] cursor-pointer"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* User Suspension / Reactivation Modal */}
      {moderationTarget && (
        <div
          className="fixed inset-0 z-[1000] flex items-center justify-center p-4 bg-[#0B1F33]/60"
          role="dialog"
          aria-modal="true"
          aria-label="Admin User Moderation"
          onClick={() => setModerationTarget(null)}
        >
          <div
            className="w-full max-w-md bg-white rounded-xl border border-[#E2E8F0] shadow-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#0B1F33] text-white px-5 py-4 flex items-center justify-between">
              <h3 className="font-display font-bold text-sm">
                {moderationTarget.nextStatus === 'suspended'
                  ? 'Suspend User Account'
                  : 'Reactivate User Account'}
              </h3>
              <button
                type="button"
                onClick={() => setModerationTarget(null)}
                aria-label="Close moderation dialog"
                className="p-1 text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <p className="text-[#172B4D] leading-relaxed">
                Confirm status change to{' '}
                <strong className="uppercase">{moderationTarget.nextStatus}</strong> for{' '}
                <strong>{moderationTarget.user.fullName}</strong> ({moderationTarget.user.email}).
                This action is recorded in the immutable Admin Audit Log and notifies the user.
              </p>
              <div>
                <label htmlFor="user-mod-reason" className="block font-semibold text-[#172B4D] mb-1">
                  Mandatory Administrative Reason
                </label>
                <textarea
                  id="user-mod-reason"
                  rows={3}
                  value={moderationReason}
                  onChange={(e) => setModerationReason(e.target.value)}
                  placeholder="Enter clear reason (min 5 characters)..."
                  className="w-full p-2.5 rounded-lg border border-[#E2E8F0] text-xs text-[#172B4D]"
                />
              </div>
              {moderationError && (
                <p className="text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2">
                  {moderationError}
                </p>
              )}
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModerationTarget(null)}
                  className="h-9 px-4 rounded-lg border border-[#E2E8F0] font-semibold text-[#172B4D] hover:bg-[#F5F7FA] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={moderationBusy}
                  onClick={() => void submitUserModeration()}
                  className={`h-9 px-4 rounded-lg text-white font-semibold cursor-pointer disabled:opacity-60 ${
                    moderationTarget.nextStatus === 'suspended'
                      ? 'bg-rose-600 hover:bg-rose-700'
                      : 'bg-[#00A99D] hover:bg-[#008F85]'
                  }`}
                >
                  {moderationBusy
                    ? 'Saving...'
                    : moderationTarget.nextStatus === 'suspended'
                    ? 'Confirm Suspension'
                    : 'Confirm Reactivation'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Owner Detail Inspection Modal (No Driver PII) */}
      {inspectingOwner && (
        <div
          className="fixed inset-0 z-[1000] flex items-center justify-center p-4 bg-[#0B1F33]/60"
          role="dialog"
          aria-modal="true"
          aria-label={`Inspect owner ${inspectingOwner.ownerName}`}
          onClick={() => setInspectingOwner(null)}
        >
          <div
            className="w-full max-w-xl max-h-[85vh] bg-white rounded-xl border border-[#E2E8F0] shadow-xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#0B1F33] text-white px-5 py-4 flex items-center justify-between">
              <div>
                <h3 className="font-display font-bold text-base">{inspectingOwner.ownerName}</h3>
                <p className="text-xs text-slate-300">
                  Owner Performance Summary · Privacy-Safe View (No Driver PII)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectingOwner(null)}
                aria-label="Close owner detail modal"
                className="p-1.5 rounded-lg text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4 text-xs custom-scroll">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 tabular-nums">
                <div className="p-3 rounded-lg bg-[#F5F7FA] border border-[#E2E8F0]">
                  <p className="text-[#64748B]">Requests</p>
                  <p className="font-bold text-base text-[#172B4D]">
                    {inspectingOwner.bookingRequests}
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-[#F5F7FA] border border-[#E2E8F0]">
                  <p className="text-[#64748B]">Confirmed/Done</p>
                  <p className="font-bold text-base text-[#00A99D]">
                    {inspectingOwner.confirmedCount + inspectingOwner.completedCount}
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-[#F5F7FA] border border-[#E2E8F0]">
                  <p className="text-[#64748B]">Cancelled/Rejected</p>
                  <p className="font-bold text-base text-rose-600">
                    {inspectingOwner.cancelledCount + inspectingOwner.rejectedCount}
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-[#F5F7FA] border border-[#E2E8F0]">
                  <p className="text-[#64748B]">Demo Earnings</p>
                  <p className="font-bold text-base text-[#102A43]">
                    ₹{inspectingOwner.simulatedGrossEarnings.toLocaleString('en-IN')}
                  </p>
                </div>
              </div>

              <div className="p-3 rounded-lg bg-[#E6F7F5]/60 border border-[#00A99D]/25 text-[#172B4D]">
                <strong>Evaluation Basis:</strong> {inspectingOwner.scoreBasisNote}
              </div>

              <div>
                <h4 className="font-semibold text-[#172B4D] mb-2">
                  Owner Listings ({inspectingOwner.listingTitles.length})
                </h4>
                {inspectingOwner.listingTitles.length === 0 ? (
                  <p className="text-[#64748B]">No live listings created by this owner yet.</p>
                ) : (
                  <div className="divide-y divide-[#E2E8F0] border border-[#E2E8F0] rounded-lg">
                    {inspectingOwner.listingTitles.map((l) => (
                      <div key={l.id} className="p-2.5 flex items-center justify-between gap-2">
                        <div>
                          <p className="font-semibold text-[#172B4D]">{l.title}</p>
                          <p className="text-[11px] text-[#64748B]">
                            {l.approxArea} · {l.status}
                          </p>
                        </div>
                        <span className="font-semibold text-[#102A43] tabular-nums">
                          ₹{l.pricePerHour}/hr
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
