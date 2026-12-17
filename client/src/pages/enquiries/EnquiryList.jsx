import React, { useEffect, useState } from 'react'
import { Eye, Mail, Phone } from 'lucide-react'
import AdminShell from '../../components/layout/AdminShell'
import DataTable from '../../components/tables/DataTable'
import { Badge, Select, Button, SearchInput, Modal, Drawer, Input, Textarea, useToast } from '../../components/ui'
import { usePermission } from '../../hooks/useAuth.jsx'
import { actionPermissions } from '../../permissions/actionPermissions'
import { listEnquiries, updateEnquiry, callEnquiry } from '../../api/enquiriesApi'

const STATUS_TONE = { NEW: 'brand', CONTACTED: 'warning', IN_PROGRESS: 'warning', PENDING: 'neutral', COMPLETED: 'success' }
const STATUSES = ['NEW', 'CONTACTED', 'IN_PROGRESS', 'PENDING', 'COMPLETED']

const when = (d, withTime = true) => (d ? new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', ...(withTime ? { hour: 'numeric', minute: '2-digit' } : {}) }) : '-')
const TYPE_LABEL = { ORGANIZATION: 'Company / organization', COLLEGE: 'College / institution', CANDIDATE: 'Candidate', OTHER: 'Other' }
const stop = (e) => e.stopPropagation()

const blankCallForm = () => ({ status: 'CONTACTED', durationSec: '', notes: '', nextFollowUpAt: '' })

function EnquiryList() {
    const hasPermission = usePermission()
    const canCall = hasPermission('ENQUIRY_CALL')
    const canUpdate = hasPermission(actionPermissions.retryCommunication) || hasPermission('ENQUIRY_UPDATE')
    const toast = useToast()

    const [rows, setRows] = useState([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')
    const [status, setStatus] = useState('')
    const [search, setSearch] = useState('')
    const [cursor, setCursor] = useState(null)
    const [hasNext, setHasNext] = useState(false)
    const [loadingMore, setLoadingMore] = useState(false)
    const [busyId, setBusyId] = useState(null)

    const [open, setOpen] = useState(null)                 // the enquiry shown in full
    const [callTarget, setCallTarget] = useState(null)
    const [callForm, setCallForm] = useState(blankCallForm())
    const [callSubmitting, setCallSubmitting] = useState(false)

    const load = (append = false) => {
        const setter = append ? setLoadingMore : setLoading
        setter(true)
        setError('')
        listEnquiries({ status: status || undefined, search: search || undefined, cursor: append ? cursor : undefined })
            .then(({ items, cursor: nextCursor, hasNext: more }) => {
                setRows((prev) => (append ? [...prev, ...items] : items))
                setCursor(nextCursor)
                setHasNext(more)
            })
            .catch((err) => setError(err.message))
            .finally(() => setter(false))
    }
    useEffect(() => { load(false) }, [status, search])

    const changeStatus = async (id, newStatus) => {
        setBusyId(id)
        try {
            await updateEnquiry(id, { status: newStatus })
            toast.success('Status updated.')
            load(false)
        } catch (err) {
            toast.error(err.message)
        } finally {
            setBusyId(null)
        }
    }

    const openCallModal = (enquiry) => {
        setCallTarget(enquiry)
        setCallForm(blankCallForm())
    }

    const submitCall = async () => {
        if (!callTarget) return
        setCallSubmitting(true)
        try {
            await callEnquiry(callTarget.id, {
                status: callForm.status,
                durationSec: callForm.durationSec ? Number(callForm.durationSec) : undefined,
                notes: callForm.notes || undefined,
                nextFollowUpAt: callForm.nextFollowUpAt || undefined,
            })
            toast.success('Call logged.')
            setCallTarget(null)
            load(false)
        } catch (err) {
            toast.error(err.message)
        } finally {
            setCallSubmitting(false)
        }
    }

    const current = open ? rows.find((r) => r.id === open.id) || open : null

    const columns = [
        { key: 'createdAt', label: 'Received', render: (r) => <div><p>{when(r.createdAt, false)}</p><p className='text-text-secondary text-[12px]'>{new Date(r.createdAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}</p></div> },
        { key: 'name', label: 'Name' },
        { key: 'type', label: 'Type', render: (r) => <Badge>{r.type}</Badge> },
        { key: 'email', label: 'Contact', render: (r) => <div><p>{r.email}</p>{r.phone && <p className='text-text-secondary'>{r.phone}</p>}</div> },
        { key: 'message', label: 'Message', render: (r) => <p className='max-w-[260px] truncate' title={r.message}>{r.message}</p> },
        {
            key: 'status', label: 'Status', render: (r) => (
                canUpdate ? (
                    <div onClick={stop}>
                        <Select value={r.status} disabled={busyId === r.id} onChange={(e) => changeStatus(r.id, e.target.value)} className='!py-1.5 !text-[12.5px] w-[150px]' aria-label={`Status of ${r.name}`}>
                            {STATUSES.map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}
                        </Select>
                    </div>
                ) : <Badge variant={STATUS_TONE[r.status]}>{r.status.replace(/_/g, ' ')}</Badge>
            ),
        },
        {
            key: 'actions', label: '', render: (r) => (
                <div className='flex items-center gap-2 justify-end' onClick={stop}>
                    <Button size='xs' variant='secondary' onClick={() => setOpen(r)}><Eye size={12} /> View</Button>
                    {canCall && (
                        <Button size='xs' variant='secondary' disabled={busyId === r.id} onClick={() => openCallModal(r)}>
                            <Phone size={12} /> Log call
                        </Button>
                    )}
                </div>
            ),
        },
    ]

    return (
        <AdminShell>
            <div className='flex items-center justify-between mb-6 flex-wrap gap-3'>
                <div>
                    <h1 className='font-display text-[22px] font-bold text-ink mb-1'>Enquiries</h1>
                    <p className='text-text-secondary text-[14px]'>Messages submitted through the public site and registration flow.</p>
                </div>
                <div className='flex items-center gap-3 flex-wrap'>
                    <SearchInput value={search} onChange={setSearch} placeholder='Search by name or email' className='w-[240px]' />
                    <Select value={status} onChange={(e) => setStatus(e.target.value)} wrapperClassName='w-[180px]'>
                        <option value=''>All statuses</option>
                        {STATUSES.map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}
                    </Select>
                </div>
            </div>

            {error && <p className='text-[13.5px] text-red-500 mb-4'>{error}</p>}

            <DataTable
                columns={columns}
                rows={rows}
                loading={loading}
                error={error}
                onRetry={() => load(false)}
                emptyLabel='No enquiries match this filter.'
                onRowClick={setOpen}
                hasNext={hasNext}
                loadingMore={loadingMore}
                onLoadMore={() => load(true)}
            />


            <Drawer open={!!current} onClose={() => setOpen(null)} title='Enquiry' widthClassName='max-w-lg'>
                {current && (
                    <div className='space-y-6'>
                        <div>
                            <div className='flex items-start justify-between gap-3'>
                                <div className='min-w-0'>
                                    <h2 className='font-display text-[20px] font-bold text-ink break-words'>{current.name}</h2>
                                    <p className='text-[13px] text-text-secondary mt-0.5'>{TYPE_LABEL[current.type] || current.type}</p>
                                </div>
                                <Badge variant={STATUS_TONE[current.status]}>{current.status.replace(/_/g, ' ')}</Badge>
                            </div>
                            <p className='text-[12.5px] text-text-secondary mt-2'>Received {when(current.createdAt)}</p>
                        </div>

                        <dl className='grid grid-cols-[110px_1fr] gap-y-3 text-[14px]'>
                            <dt className='text-text-secondary'>Email</dt><dd className='break-all'><a className='text-accent underline' href={`mailto:${current.email}`}>{current.email}</a></dd>
                            <dt className='text-text-secondary'>Phone</dt><dd>{current.phone ? <a className='text-accent underline' href={`tel:${current.phone}`}>{current.phone}</a> : '-'}</dd>
                            <dt className='text-text-secondary'>First contacted</dt><dd>{when(current.contactedAt)}</dd>
                            <dt className='text-text-secondary'>Completed</dt><dd>{when(current.completedAt)}</dd>
                            {current.assignedTo && (<><dt className='text-text-secondary'>Assigned to</dt><dd>{current.assignedTo}</dd></>)}
                        </dl>

                        <div>
                            <h3 className='text-[12px] font-semibold uppercase tracking-wide text-text-secondary mb-2'>Message</h3>
                            <div className='rounded-xl border border-line bg-bg p-4 text-[14px] leading-relaxed text-ink whitespace-pre-wrap break-words max-h-[320px] overflow-auto'>{current.message}</div>
                        </div>

                        {(current.callNotes || current.callDurationSec != null || current.nextFollowUpAt) && (
                            <div>
                                <h3 className='text-[12px] font-semibold uppercase tracking-wide text-text-secondary mb-2'>Last call</h3>
                                <div className='rounded-xl border border-line p-4 text-[14px] space-y-1'>
                                    {current.callDurationSec != null && <p>Duration: {Math.floor(current.callDurationSec / 60)} min {current.callDurationSec % 60} s</p>}
                                    {current.nextFollowUpAt && <p>Next follow-up: {when(current.nextFollowUpAt, false)}</p>}
                                    {current.callNotes && <p className='whitespace-pre-wrap'>{current.callNotes}</p>}
                                </div>
                            </div>
                        )}

                        <div className='flex flex-wrap items-center gap-3 pt-2 border-t border-line'>
                            {canUpdate && (
                                <Select value={current.status} disabled={busyId === current.id} onChange={(e) => changeStatus(current.id, e.target.value)} wrapperClassName='w-[180px]' aria-label='Change status'>
                                    {STATUSES.map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}
                                </Select>
                            )}
                            {canCall && <Button size='sm' variant='secondary' onClick={() => openCallModal(current)}><Phone size={14} /> Log call</Button>}
                            <a href={`mailto:${current.email}?subject=${encodeURIComponent('Your WorkmateIQ enquiry')}`} className='inline-flex'><Button size='sm' variant='secondary'><Mail size={14} /> Reply by email</Button></a>
                        </div>
                    </div>
                )}
            </Drawer>

            <Modal
                open={!!callTarget}
                onClose={() => (callSubmitting ? undefined : setCallTarget(null))}
                title={callTarget ? `Log call - ${callTarget.name}` : 'Log call'}
                footer={
                    <>
                        <Button variant='secondary' onClick={() => setCallTarget(null)} disabled={callSubmitting}>Cancel</Button>
                        <Button onClick={submitCall} disabled={callSubmitting}>{callSubmitting ? 'Saving...' : 'Save Call'}</Button>
                    </>
                }
            >
                <div className='space-y-4'>
                    <Select
                        label='Call status'
                        value={callForm.status}
                        onChange={(e) => setCallForm((f) => ({ ...f, status: e.target.value }))}
                    >
                        {STATUSES.map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}
                    </Select>
                    <Input
                        label='Duration (seconds)'
                        type='number'
                        min='0'
                        value={callForm.durationSec}
                        onChange={(e) => setCallForm((f) => ({ ...f, durationSec: e.target.value }))}
                        placeholder='e.g. 180'
                    />
                    <Textarea
                        label='Notes'
                        value={callForm.notes}
                        onChange={(e) => setCallForm((f) => ({ ...f, notes: e.target.value }))}
                        rows={3}
                        placeholder='What was discussed on the call?'
                    />
                    <Input
                        label='Next follow-up'
                        type='date'
                        value={callForm.nextFollowUpAt}
                        onChange={(e) => setCallForm((f) => ({ ...f, nextFollowUpAt: e.target.value }))}
                    />
                </div>
            </Modal>
        </AdminShell>
    )
}

export default EnquiryList
