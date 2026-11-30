import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { analyticsAPI, swapAPI } from '../../services/api'
import LoadingSpinner from '../../components/ui/LoadingSpinner'
import useAuthStore from '../../store/authStore'
import { formatDate } from '../../utils/formatting'

const ManagerDashboard = () => {
  const { user } = useAuthStore()
  const [stats, setStats] = useState(null)
  const [pendingSwaps, setPendingSwaps] = useState([])
  const [loading, setLoading] = useState(true)
  const [actioningId, setActioningId] = useState(null)

  const fetchDashboard = async () => {
    try {
      const [dashRes, swapRes] = await Promise.all([
        analyticsAPI.getDashboard(),
        swapAPI.getAll({ status: 'pending_manager', limit: 10 }).catch(() => ({ data: { data: [] } }))
      ])
      setStats(dashRes.data?.data)
      setPendingSwaps(swapRes.data?.data || [])
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchDashboard()
  }, [])

  const handleReviewSwap = async (swapId, action) => {
    const comment = action === 'reject' ? prompt('Enter reason for rejection (optional):') : ''
    setActioningId(swapId)
    try {
      await swapAPI.review(swapId, { action, reviewComment: comment || '' })
      alert(action === 'approve' ? 'Shift swap approved and schedule updated!' : 'Shift swap rejected.')
      fetchDashboard()
    } catch (err) {
      alert(err.response?.data?.message || 'Review action failed.')
    } finally {
      setActioningId(null)
    }
  }

  if (loading) return <LoadingSpinner fullPage />

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Department Operations</h1>
          <p className="text-sm text-slate-500 mt-1">
            Managing: {user?.managedDepartments?.[0]?.name || user?.department?.name || 'Department'}
          </p>
        </div>
        <Link to="/roster/generate" className="btn-primary">
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 10V3L4 14h7v7l9-11h-7z" />
          </svg>
          <span>Generate Department Roster</span>
        </Link>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="card p-5">
          <span className="text-sm font-medium text-slate-500">Upcoming Shifts</span>
          <div className="mt-2 text-3xl font-bold text-slate-900">{stats?.upcomingShifts || 0}</div>
          <p className="text-xs text-slate-400 mt-1">Scheduled for this period</p>
        </div>
        <div className="card p-5">
          <span className="text-sm font-medium text-slate-500">Pending Leave Requests</span>
          <div className="mt-2 text-3xl font-bold text-amber-600">{stats?.pendingLeave || 0}</div>
          <p className="text-xs text-slate-400 mt-1">Require review & sign-off</p>
        </div>
        <div className="card p-5">
          <span className="text-sm font-medium text-slate-500">Shift Swaps Awaiting Sign-off</span>
          <div className="mt-2 text-3xl font-bold text-blue-600">{pendingSwaps.length}</div>
          <p className="text-xs text-slate-400 mt-1">Accepted by both staff</p>
        </div>
        <div className="card p-5">
          <span className="text-sm font-medium text-slate-500">Active Medical Personnel</span>
          <div className="mt-2 text-3xl font-bold text-primary-600">{stats?.activeEmployees || 0}</div>
          <p className="text-xs text-slate-400 mt-1">Available for scheduling</p>
        </div>
      </div>

      {/* Pending Shift Swaps Management */}
      <div className="card">
        <div className="card-header flex items-center justify-between">
          <div>
            <h3 className="font-semibold text-slate-900">Shift Swap Requests Awaiting Manager Approval</h3>
            <p className="text-xs text-slate-500 mt-0.5">Pre-validated by constraint engine: zero conflicts and qualification-compatible</p>
          </div>
          <span className="badge badge-blue">{pendingSwaps.length} pending</span>
        </div>
        <div className="card-body p-0">
          {pendingSwaps.length > 0 ? (
            <div className="divide-y divide-slate-100">
              {pendingSwaps.map(sw => {
                const reqName = sw.requester ? `${sw.requester.firstName} ${sw.requester.lastName}` : 'Staff A'
                const tgtName = sw.targetEmployee ? `${sw.targetEmployee.firstName} ${sw.targetEmployee.lastName}` : 'Staff B'
                return (
                  <div key={sw._id} className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-slate-50 text-xs">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-900">{reqName}</span>
                        <span className="text-slate-400 font-bold">⇄</span>
                        <span className="font-bold text-slate-900">{tgtName}</span>
                      </div>
                      <p className="text-slate-600">
                        <span className="font-medium text-primary-700">{formatDate(sw.requesterAssignment?.date)} ({sw.requesterAssignment?.shiftTemplate?.name || sw.requesterAssignment?.shiftType})</span>
                        {' '}exchanging with{' '}
                        <span className="font-medium text-primary-700">{formatDate(sw.targetAssignment?.date)} ({sw.targetAssignment?.shiftTemplate?.name || sw.targetAssignment?.shiftType})</span>
                      </p>
                      {sw.reason && <p className="text-slate-500 italic font-normal">Reason: "{sw.reason}"</p>}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={() => handleReviewSwap(sw._id, 'approve')}
                        disabled={actioningId === sw._id}
                        className="btn-primary text-xs py-1.5 px-3 bg-emerald-600 hover:bg-emerald-700"
                      >
                        Approve Swap
                      </button>
                      <button
                        onClick={() => handleReviewSwap(sw._id, 'reject')}
                        disabled={actioningId === sw._id}
                        className="btn btn-secondary text-xs py-1.5 px-3 text-red-600 hover:bg-red-50"
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          ) : (
            <div className="p-6 text-center text-sm text-slate-400">
              No shift swap requests currently awaiting managerial review.
            </div>
          )}
        </div>
      </div>

      {/* Quick Links Banner */}
      <div className="card p-6 bg-primary-50/50 border-primary-100 flex flex-col md:flex-row items-center justify-between gap-4">
        <div>
          <h3 className="font-semibold text-slate-900">Automate Department Schedule with CP-SAT</h3>
          <p className="text-sm text-slate-600 mt-1">
            OR-Tools constraint programming checks minimum rest, prevents overlap, respects approved leave, and balances night/weekend duties fairly.
          </p>
        </div>
        <Link to="/roster/generate" className="btn-primary whitespace-nowrap">
          Launch Optimizer
        </Link>
      </div>
    </div>
  )
}

export default ManagerDashboard
