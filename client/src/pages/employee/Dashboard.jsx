import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { rosterAPI, leaveAPI, swapAPI, availabilityAPI } from '../../services/api'
import LoadingSpinner from '../../components/ui/LoadingSpinner'
import Modal from '../../components/ui/Modal'
import useAuthStore from '../../store/authStore'
import { formatDate, formatTime, SHIFT_COLORS } from '../../utils/formatting'

const EmployeeDashboard = () => {
  const { user } = useAuthStore()
  const [shifts, setShifts] = useState([])
  const [leaves, setLeaves] = useState([])
  const [swaps, setSwaps] = useState([])
  const [activeRosterId, setActiveRosterId] = useState('')
  const [loading, setLoading] = useState(true)

  // Swap modal states
  const [showSwapModal, setShowSwapModal] = useState(false)
  const [selectedShift, setSelectedShift] = useState(null)
  const [availablePeerShifts, setAvailablePeerShifts] = useState([])
  const [selectedTargetShiftId, setSelectedTargetShiftId] = useState('')
  const [swapReason, setSwapReason] = useState('')
  const [swapSubmitting, setSwapSubmitting] = useState(false)
  const [loadingPeerShifts, setLoadingPeerShifts] = useState(false)

  // Availability modal states
  const [showAvailModal, setShowAvailModal] = useState(false)
  const [availWeek, setAvailWeek] = useState('')
  const [unavailableDatesText, setUnavailableDatesText] = useState('')
  const [preferredShifts, setPreferredShifts] = useState(['morning'])
  const [availSubmitting, setAvailSubmitting] = useState(false)

  const fetchEmployeeData = async () => {
    try {
      const [shiftRes, leaveRes, swapRes] = await Promise.all([
        rosterAPI.getAll({ limit: 5 }).catch(() => ({ data: { data: [] } })),
        leaveAPI.getAll({ limit: 5 }).catch(() => ({ data: { data: [] } })),
        swapAPI.getAll({ limit: 10 }).catch(() => ({ data: { data: [] } }))
      ])

      const rList = shiftRes.data?.data || []
      const currentRoster = rList.find(r => r.status === 'published') || rList[0]

      if (currentRoster?._id) {
        setActiveRosterId(currentRoster._id)
        const assignRes = await rosterAPI.getAssignments(currentRoster._id, { employee: user._id })
        setShifts(assignRes.data?.data || [])
      }
      setLeaves(leaveRes.data?.data || [])
      setSwaps(swapRes.data?.data || [])
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchEmployeeData()
  }, [user?._id])

  // Open swap modal and load potential peer shifts from the current roster
  const handleOpenSwapModal = async (shift) => {
    setSelectedShift(shift)
    setShowSwapModal(true)
    setSelectedTargetShiftId('')
    setSwapReason('')
    setLoadingPeerShifts(true)

    try {
      const targetRosterId = typeof shift.roster === 'object' ? shift.roster?._id : (shift.roster || activeRosterId)
      if (targetRosterId) {
        const res = await rosterAPI.getAssignments(targetRosterId, { scope: 'peers' })
        const allAssignments = res.data?.data || []
        // Eligible peer shifts: different employee
        const peers = allAssignments.filter(a => {
          const empId = typeof a.employee === 'object' ? a.employee?._id : a.employee
          return empId && empId.toString() !== user._id.toString()
        })
        setAvailablePeerShifts(peers)
      }
    } catch (err) {
      console.error('Failed to load peer shifts', err)
    } finally {
      setLoadingPeerShifts(false)
    }
  }

  const handleCreateSwap = async (e) => {
    e.preventDefault()
    if (!selectedTargetShiftId) {
      alert('Please select a colleague shift to swap with.')
      return
    }
    setSwapSubmitting(true)
    try {
      await swapAPI.create({
        requesterAssignmentId: selectedShift._id,
        targetAssignmentId: selectedTargetShiftId,
        reason: swapReason,
      })
      alert('Shift swap request sent successfully! Colleague notified.')
      setShowSwapModal(false)
      fetchEmployeeData()
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to submit swap request.')
    } finally {
      setSwapSubmitting(false)
    }
  }

  const handleRespondSwap = async (swapId, response) => {
    try {
      await swapAPI.respond(swapId, { response })
      alert(response === 'accept' ? 'Shift swap accepted and forwarded to manager!' : 'Shift swap declined.')
      fetchEmployeeData()
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to respond to swap.')
    }
  }

  const handleSaveAvailability = async (e) => {
    e.preventDefault()
    if (!availWeek) {
      alert('Please select a week start date.')
      return
    }
    setAvailSubmitting(true)
    try {
      const unavail = unavailableDatesText
        .split('\n')
        .map(d => d.trim())
        .filter(d => Boolean(d) && !isNaN(Date.parse(d)))

      await availabilityAPI.submit({
        weekStartDate: availWeek,
        unavailableDates: unavail,
        slots: [],
      })
      alert('Availability preferences saved successfully!')
      setShowAvailModal(false)
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to save availability.')
    } finally {
      setAvailSubmitting(false)
    }
  }

  if (loading) return <LoadingSpinner fullPage />

  const nextShift = shifts.find(s => new Date(s.startDatetime) >= new Date()) || shifts[0]
  const incomingSwaps = swaps.filter(s => s.targetEmployee?._id === user._id && s.status === 'pending_target')
  const otherSwaps = swaps.filter(s => !(s.targetEmployee?._id === user._id && s.status === 'pending_target'))

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Welcome, {user?.firstName}!</h1>
          <p className="text-sm text-slate-500 mt-1">
            {user?.profile?.jobTitle || user?.profile?.jobCategory} • {user?.department?.name || 'Hospital Staff'}
          </p>
        </div>
        <button
          onClick={() => {
            const nextMon = new Date()
            nextMon.setDate(nextMon.getDate() + ((1 + 7 - nextMon.getDay()) % 7))
            setAvailWeek(nextMon.toISOString().split('T')[0])
            setShowAvailModal(true)
          }}
          className="btn btn-secondary self-start sm:self-auto text-xs py-2 px-3 flex items-center gap-1.5"
        >
          <svg className="w-4 h-4 text-slate-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
          </svg>
          <span>Submit Availability</span>
        </button>
      </div>

      {/* Prominent Next Shift Card */}
      <div className="card p-6 bg-gradient-to-r from-primary-900 to-slate-900 text-white shadow-md">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <span className="text-xs uppercase tracking-wider font-semibold text-primary-300">Your Next Assignment</span>
            {nextShift ? (
              <div className="mt-2">
                <h2 className="text-2xl font-bold">{nextShift.shiftTemplate?.name || nextShift.shiftType}</h2>
                <p className="text-primary-100 text-sm mt-1">
                  {formatDate(nextShift.date)} • {formatTime(nextShift.startDatetime)} – {formatTime(nextShift.endDatetime)}
                </p>
                <div className="mt-3 flex items-center gap-2">
                  <span className="badge bg-primary-800 text-primary-200 border border-primary-700">
                    {nextShift.department?.name || 'Department'}
                  </span>
                  {nextShift.isNightShift && (
                    <span className="badge bg-purple-900 text-purple-200">Night Shift</span>
                  )}
                  {nextShift.isWeekendShift && (
                    <span className="badge bg-blue-900 text-blue-200">Weekend Duty</span>
                  )}
                </div>
              </div>
            ) : (
              <p className="mt-2 text-slate-300 text-sm">No upcoming shifts scheduled in the active roster.</p>
            )}
          </div>
          <Link to="/roster" className="btn btn-secondary self-start sm:self-auto bg-white/10 text-white border-white/20 hover:bg-white/20">
            View Full Calendar
          </Link>
        </div>
      </div>

      {/* Pending Incoming Swap Alerts */}
      {incomingSwaps.length > 0 && (
        <div className="card p-5 border-amber-200 bg-amber-50/70">
          <div className="flex items-center gap-2 text-amber-900 font-bold text-sm mb-3">
            <svg className="w-5 h-5 text-amber-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />
            </svg>
            <span>Incoming Shift Swap Requests Awaiting Your Response ({incomingSwaps.length})</span>
          </div>
          <div className="space-y-3">
            {incomingSwaps.map(sw => {
              const reqName = sw.requester ? `${sw.requester.firstName} ${sw.requester.lastName}` : 'A colleague'
              return (
                <div key={sw._id} className="bg-white p-4 rounded-lg border border-amber-200 shadow-2xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs">
                  <div>
                    <span className="font-semibold text-slate-900">{reqName}</span> wants to give you their shift on{' '}
                    <span className="font-semibold">{formatDate(sw.requesterAssignment?.date)} ({sw.requesterAssignment?.shiftTemplate?.name || sw.requesterAssignment?.shiftType})</span> in exchange for your shift on{' '}
                    <span className="font-semibold">{formatDate(sw.targetAssignment?.date)} ({sw.targetAssignment?.shiftTemplate?.name || sw.targetAssignment?.shiftType})</span>.
                    {sw.reason && <p className="text-slate-500 italic mt-1 font-normal">Reason: "{sw.reason}"</p>}
                  </div>
                  <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
                    <button
                      onClick={() => handleRespondSwap(sw._id, 'accept')}
                      className="btn-primary text-xs py-1.5 px-3 bg-emerald-600 hover:bg-emerald-700"
                    >
                      Accept Swap
                    </button>
                    <button
                      onClick={() => handleRespondSwap(sw._id, 'reject')}
                      className="btn btn-secondary text-xs py-1.5 px-3 text-red-600 hover:bg-red-50"
                    >
                      Decline
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Assigned shifts with Swap Request button */}
        <div className="card">
          <div className="card-header flex items-center justify-between">
            <h3 className="font-semibold text-slate-900">Recent & Upcoming Duties</h3>
            <Link to="/roster" className="text-xs text-primary-600 hover:text-primary-700 font-medium">Calendar →</Link>
          </div>
          <div className="card-body p-0">
            {shifts.length > 0 ? (
              <div className="divide-y divide-slate-100">
                {shifts.slice(0, 5).map(s => {
                  const style = SHIFT_COLORS[s.shiftType] || SHIFT_COLORS.morning
                  return (
                    <div key={s._id} className="p-4 flex items-center justify-between hover:bg-slate-50">
                      <div>
                        <p className="text-sm font-semibold text-slate-900">{formatDate(s.date)}</p>
                        <p className="text-xs text-slate-500">{formatTime(s.startDatetime)} – {formatTime(s.endDatetime)}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className={`badge ${style.bg} ${style.text} border ${style.border}`}>
                          {s.shiftTemplate?.name || s.shiftType}
                        </span>
                        <button
                          onClick={() => handleOpenSwapModal(s)}
                          className="btn btn-secondary text-[11px] py-1 px-2.5 text-slate-600 hover:bg-slate-100"
                          title="Request to swap this shift with a peer"
                        >
                          Swap
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            ) : (
              <div className="p-6 text-center text-sm text-slate-400">No shifts assigned.</div>
            )}
          </div>
        </div>

        {/* Shift Swap Requests Status */}
        <div className="card">
          <div className="card-header flex items-center justify-between">
            <h3 className="font-semibold text-slate-900">Shift Swap Status</h3>
            <span className="text-xs text-slate-400">{otherSwaps.length} logged</span>
          </div>
          <div className="card-body p-0">
            {otherSwaps.length > 0 ? (
              <div className="divide-y divide-slate-100">
                {otherSwaps.slice(0, 5).map(sw => {
                  const isRequester = sw.requester?._id === user._id
                  const otherParty = isRequester
                    ? (sw.targetEmployee ? `${sw.targetEmployee.firstName} ${sw.targetEmployee.lastName}` : 'Colleague')
                    : (sw.requester ? `${sw.requester.firstName} ${sw.requester.lastName}` : 'Colleague')

                  let statusBadge = 'badge-yellow'
                  if (sw.status === 'approved') statusBadge = 'badge-green'
                  if (sw.status === 'rejected') statusBadge = 'badge-red'
                  if (sw.status === 'pending_manager') statusBadge = 'badge-blue'

                  return (
                    <div key={sw._id} className="p-4 flex items-center justify-between hover:bg-slate-50 text-xs">
                      <div>
                        <p className="font-semibold text-slate-900">
                          {isRequester ? `Requested swap with ${otherParty}` : `Request from ${otherParty}`}
                        </p>
                        <p className="text-slate-500 mt-0.5">
                          {formatDate(sw.requesterAssignment?.date)} ⇄ {formatDate(sw.targetAssignment?.date)}
                        </p>
                      </div>
                      <span className={`badge ${statusBadge} uppercase text-[10px]`}>
                        {sw.status.replace('_', ' ')}
                      </span>
                    </div>
                  )
                })}
              </div>
            ) : (
              <div className="p-6 text-center text-sm text-slate-400">No active swap requests.</div>
            )}
          </div>
        </div>
      </div>

      {/* Leave Requests */}
      <div className="card">
        <div className="card-header flex items-center justify-between">
          <h3 className="font-semibold text-slate-900">Your Leave Requests</h3>
          <Link to="/leave" className="text-xs text-primary-600 hover:text-primary-700 font-medium">Request Leave →</Link>
        </div>
        <div className="card-body p-0">
          {leaves.length > 0 ? (
            <div className="divide-y divide-slate-100">
              {leaves.slice(0, 5).map(l => (
                <div key={l._id} className="p-4 flex items-center justify-between hover:bg-slate-50">
                  <div>
                    <p className="text-sm font-semibold text-slate-900 capitalize">{l.leaveType} Leave</p>
                    <p className="text-xs text-slate-500">{formatDate(l.startDate)} – {formatDate(l.endDate)}</p>
                  </div>
                  <span className={`badge ${l.status === 'approved' ? 'badge-green' : l.status === 'rejected' ? 'badge-red' : 'badge-yellow'}`}>
                    {l.status}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-6 text-center text-sm text-slate-400">No leave requests submitted.</div>
          )}
        </div>
      </div>

      {/* Modal: Request Shift Swap */}
      {showSwapModal && selectedShift && (
        <Modal
          isOpen={showSwapModal}
          onClose={() => setShowSwapModal(false)}
          title="Request Peer Shift Swap"
        >
          <form onSubmit={handleCreateSwap} className="space-y-4">
            <div className="p-3 bg-slate-50 rounded-lg text-xs space-y-1">
              <span className="font-semibold text-slate-700">Your Duty to Exchange:</span>
              <p className="text-slate-900 font-bold">
                {formatDate(selectedShift.date)} • {selectedShift.shiftTemplate?.name || selectedShift.shiftType} ({formatTime(selectedShift.startDatetime)} – {formatTime(selectedShift.endDatetime)})
              </p>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-600 uppercase block mb-1">
                Select Colleague Shift to Swap With:
              </label>
              {loadingPeerShifts ? (
                <LoadingSpinner />
              ) : availablePeerShifts.length > 0 ? (
                <select
                  value={selectedTargetShiftId}
                  onChange={(e) => setSelectedTargetShiftId(e.target.value)}
                  className="form-select text-xs w-full"
                  required
                >
                  <option value="">-- Choose Colleague Shift --</option>
                  {availablePeerShifts.map(p => {
                    const pName = p.employee?.firstName ? `${p.employee.firstName} ${p.employee.lastName}` : 'Colleague'
                    const pDept = p.department?.name || ''
                    const pTime = p.startDatetime ? `${formatTime(p.startDatetime)} – ${formatTime(p.endDatetime)}` : ''
                    return (
                      <option key={p._id} value={p._id}>
                        {formatDate(p.date)}: {pName} [{pDept}] • {p.shiftTemplate?.name || p.shiftType} ({pTime})
                      </option>
                    )
                  })}
                </select>
              ) : (
                <p className="text-xs text-slate-500">No other colleague assignments found in this roster schedule.</p>
              )}
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-600 uppercase block mb-1">
                Reason for Swap Request:
              </label>
              <textarea
                value={swapReason}
                onChange={(e) => setSwapReason(e.target.value)}
                placeholder="e.g. Family commitment, medical appointment..."
                className="form-input text-xs w-full h-20"
                required
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowSwapModal(false)}
                className="btn btn-secondary text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={swapSubmitting || !selectedTargetShiftId}
                className="btn-primary text-xs"
              >
                {swapSubmitting ? 'Sending Request...' : 'Send Swap Request'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Modal: Submit Availability */}
      {showAvailModal && (
        <Modal
          isOpen={showAvailModal}
          onClose={() => setShowAvailModal(false)}
          title="Submit Weekly Availability"
        >
          <form onSubmit={handleSaveAvailability} className="space-y-4 text-xs">
            <div>
              <label className="font-semibold text-slate-700 block mb-1">Week Commencing (Start Date):</label>
              <input
                type="date"
                value={availWeek}
                onChange={(e) => setAvailWeek(e.target.value)}
                className="form-input text-xs w-full"
                required
              />
            </div>

            <div>
              <label className="font-semibold text-slate-700 block mb-1">Unavailable Dates (YYYY-MM-DD, one per line):</label>
              <textarea
                value={unavailableDatesText}
                onChange={(e) => setUnavailableDatesText(e.target.value)}
                placeholder="2026-12-05&#10;2026-12-06"
                className="form-input text-xs w-full h-24 font-mono"
              />
              <p className="text-[11px] text-slate-400 mt-1">The CP-SAT scheduling engine will enforce zero duty assignments on marked unavailable days.</p>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAvailModal(false)}
                className="btn btn-secondary text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={availSubmitting}
                className="btn-primary text-xs"
              >
                {availSubmitting ? 'Saving...' : 'Save Availability'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}

export default EmployeeDashboard
