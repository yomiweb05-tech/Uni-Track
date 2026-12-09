import { zodResolver } from '@hookform/resolvers/zod'
import {
  Activity,
  Archive,
  ArrowDownRight,
  ArrowUpRight,
  Bell,
  Boxes,
  Building2,
  Check,
  ChevronDown,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  PackagePlus,
  Plus,
  Search,
  ShieldCheck,
  Tag,
  X,
} from 'lucide-react'
import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { useForm } from 'react-hook-form'
import { useLocation, useNavigate } from 'react-router-dom'
import { z } from 'zod'
import { api, loginRequest } from './api'
import type {
  ActivityRecord,
  Asset,
  Category,
  Dashboard,
  Department,
  InventoryItem,
  Location,
  RequestRecord,
  User,
} from './types'

const DashboardCharts = lazy(() => import('./DashboardCharts'))

const assetSchema = z.object({
  asset_tag: z.string().min(2, 'Enter an asset tag'),
  name: z.string().min(2, 'Enter an asset name'),
  category_id: z.coerce.number().int().positive(),
  location_id: z.coerce.number().int().positive(),
  department_id: z.coerce.number().int().positive().optional(),
  condition: z.enum(['new', 'good', 'fair', 'poor', 'damaged']),
  purchase_cost: z.union([z.coerce.number().min(0), z.literal('')]).optional(),
})
type AssetForm = z.input<typeof assetSchema>

const inventorySchema = z.object({
  sku: z.string().min(2, 'Enter an item code'),
  name: z.string().min(2, 'Enter an item name'),
  category_id: z.coerce.number().int().positive(),
  location_id: z.coerce.number().int().positive(),
  department_id: z.coerce.number().int().positive().optional(),
  quantity: z.coerce.number().int().min(0),
  minimum_quantity: z.coerce.number().int().min(0),
  unit: z.string().min(1),
})
type InventoryForm = z.input<typeof inventorySchema>

const roleLabels: Record<string, string> = {
  super_admin: 'Super administrator',
  departmental_admin: 'Department administrator',
  inventory_officer: 'Inventory officer',
  staff_member: 'Staff member',
  auditor: 'Read-only auditor',
}

const ADMIN_EMAIL = 'kingyomi50@gmail.com'
const routeLabels: Record<string, string> = { '/': 'Overview', '/assets': 'Assets', '/inventory': 'Inventory', '/requests': 'Requests', '/activity': 'Activity log', '/departments': 'Departments', '/admin': 'Admin panel' }
const routePaths: Record<string, string> = { Overview: '/', Assets: '/assets', Inventory: '/inventory', Requests: '/requests', 'Activity log': '/activity', Departments: '/departments', 'Admin panel': '/admin' }

function App() {
  const [user, setUser] = useState<User | null>(null)
  const [authLoading, setAuthLoading] = useState(() => Boolean(localStorage.getItem('unitrack.access_token')))

  useEffect(() => {
    const token = localStorage.getItem('unitrack.access_token')
    if (!token) return
    api.get<User>('/auth/me')
      .then(({ data }) => setUser(data))
      .catch(() => localStorage.removeItem('unitrack.access_token'))
      .finally(() => setAuthLoading(false))
  }, [])

  useEffect(() => {
    function handleUnauthorized() {
      localStorage.removeItem('unitrack.access_token')
      localStorage.removeItem('unitrack.refresh_token')
      setUser(null)
    }
    window.addEventListener('unitrack-unauthorized', handleUnauthorized)
    return () => window.removeEventListener('unitrack-unauthorized', handleUnauthorized)
  }, [])

  async function signIn(email: string, password: string) {
    const result = await loginRequest(email, password)
    localStorage.setItem('unitrack.access_token', result.access_token)
    const current = await api.get<User>('/auth/me')
    setUser(current.data)
  }

  function signOut() {
    void api.post('/auth/logout').catch(() => {})
    localStorage.removeItem('unitrack.access_token')
    localStorage.removeItem('unitrack.refresh_token')
    setUser(null)
  }

  if (authLoading) return <div className="boot-screen"><div className="spinner" />Loading your workspace</div>
  if (!user) return <LoginPage onLogin={signIn} />
  return <Workspace user={user} onSignOut={signOut} />
}

function LoginPage({ onLogin }: { onLogin: (email: string, password: string) => Promise<void> }) {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [departments, setDepartments] = useState<Department[]>([])

  useEffect(() => {
    if (mode === 'register') api.get<Department[]>('/departments/public').then(({ data }) => setDepartments(data)).catch(() => {})
  }, [mode])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setBusy(true)
    const form = new FormData(event.currentTarget)
    try {
      if (mode === 'register') {
        await api.post('/auth/register', {
          full_name: String(form.get('full_name')),
          email: String(form.get('email')),
          password: String(form.get('password')),
          department_id: form.get('department_id') ? Number(form.get('department_id')) : null,
        })
      }
      await onLogin(String(form.get('email')), String(form.get('password')))
    } catch (error: any) {
      const detail = error?.response?.data?.detail
      setError(detail ? String(detail) : (mode === 'register' ? 'Account could not be created. Check your details.' : 'We couldn’t verify those details. Please try again.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="login-page">
      <div className="login-art">
        <div className="brand brand-light"><span className="brand-mark"><Boxes size={20} /></span><span>unitrack</span></div>
        <div className="login-message">
          <div className="eyebrow">DEPARTMENTAL ASSET MANAGEMENT</div>
          <h1>Everything in its right place.</h1>
          <p>One clear view of your department’s equipment, supplies and the people responsible for them.</p>
          <img src="/student.jpg" alt="Student" className="login-student-image" />
        </div>
        <div className="art-footer"><span className="art-grid" /><span>Built for better accountability.</span></div>
      </div>
      <section className="login-panel">
        <div className="login-card">
          <span className="eyebrow">WELCOME {mode === 'register' ? 'ABOARD' : 'BACK'}</span>
          <h2>{mode === 'register' ? 'Create an account' : 'Sign in to UniTrack'}</h2>
          <p className="muted">{mode === 'register' ? 'Register to access your department workspace.' : 'Use your department account to continue.'}</p>
          <form onSubmit={submit} className="login-form">
            {mode === 'register' && <label>Full name<input name="full_name" required placeholder="Jane Doe" /></label>}
            <label>Email address<input name="email" type="email" autoComplete="username" placeholder="you@university.edu" required /></label>
            <label>Password<input name="password" type="password" autoComplete="current-password" placeholder={mode === 'register' ? 'At least 12 characters' : 'Enter your password'} required minLength={mode === 'register' ? 12 : undefined} /></label>
            {mode === 'register' && <label>Department<select name="department_id" defaultValue=""><option value="">Select department (optional)</option>{departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>}
            {error && <div className="form-error" role="alert">{error}</div>}
            <button className="button button-primary button-wide" disabled={busy}>{busy ? (mode === 'register' ? 'Creating…' : 'Signing in…') : (mode === 'register' ? 'Create account' : 'Sign in')}<ArrowUpRight size={17} /></button>
          </form>
          <button className="text-button" type="button" onClick={() => { setMode(mode === 'register' ? 'login' : 'register'); setError('') }}>{mode === 'register' ? 'Already have an account? Sign in' : 'Need an account? Create one'}</button>
          <div className="login-note"><ShieldCheck size={16} /> Protected access for authorized personnel</div>
        </div>
        <div className="login-copyright">© 2026 UniTrack · Departmental Inventory</div>
      </section>
    </main>
  )
}

function Workspace({ user, onSignOut }: { user: User; onSignOut: () => void }) {
  const navigate = useNavigate()
  const path = useLocation().pathname
  const active = routeLabels[path] ?? 'Overview'
  const setActive = (label: string) => navigate(routePaths[label] ?? '/')
  const [mobileMenu, setMobileMenu] = useState(false)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [pendingRequests, setPendingRequests] = useState(0)
  const [todayLabel] = useState(() => new Intl.DateTimeFormat('en', { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date()))
  const [greeting] = useState(() => {
    const hour = new Date().getHours()
    return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
  })
  const nav = [
    { title: 'WORKSPACE', items: [{ label: 'Overview', icon: LayoutDashboard }, { label: 'Assets', icon: Tag }, { label: 'Inventory', icon: Archive }, { label: 'Requests', icon: ClipboardList }] },
    { title: 'MANAGEMENT', items: [{ label: 'Activity log', icon: Activity }, ...(user.email.toLowerCase() === ADMIN_EMAIL ? [{ label: 'Admin panel', icon: ShieldCheck }] : [])] },
  ]

  useEffect(() => {
    function handleNavigateSection(event: Event) {
      const section = (event as CustomEvent<string>).detail
      if (section && routePaths[section]) navigate(routePaths[section])
    }
    window.addEventListener('navigate-section', handleNavigateSection)
    return () => window.removeEventListener('navigate-section', handleNavigateSection)
  }, [navigate])

  useEffect(() => {
    api.get<Dashboard>('/dashboard')
      .then(({ data }) => setPendingRequests(data.pending_requests))
      .catch(() => setPendingRequests(0))
  }, [active])

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileMenu ? 'sidebar-open' : ''}`}>
        <div className="brand"><span className="brand-mark"><Boxes size={20} /></span><span>unitrack</span></div>
        <div className="department-card"><span className="department-icon"><Building2 size={17} /></span><span><b>{user.department_name ?? 'University-wide access'}</b><small>{roleLabels[user.role] ?? 'Workspace'}</small></span></div>
        <nav className="side-nav">
          {nav.map((section) => <div className="nav-section" key={section.title}>
            <span className="nav-heading">{section.title}</span>
            {section.items.map(({ label, icon: Icon }) => <button key={label} className={`nav-link ${active === label ? 'nav-active' : ''}`} onClick={() => { setActive(label); setMobileMenu(false) }}><Icon size={18} /><span>{label}</span>{label === 'Requests' && pendingRequests > 0 && <span className="nav-dot" />}</button>)}
          </div>)}
        </nav>
        <div className="sidebar-bottom">
          <div className="help-card"><span className="help-icon"><ShieldCheck size={17} /></span><b>Need a hand?</b><p>Contact your system administrator for help with access.</p></div>
          <div className="user-card"><div className="avatar">{user.full_name.split(' ').map((part) => part[0]).slice(0, 2).join('').toUpperCase()}</div><span className="user-info"><b>{user.full_name}</b><small>{roleLabels[user.role] ?? user.role}</small></span><button aria-label="Sign out" className="icon-button" onClick={onSignOut}><LogOut size={17} /></button></div>
        </div>
      </aside>
      {mobileMenu && <button className="mobile-backdrop" onClick={() => setMobileMenu(false)} aria-label="Close menu" />}
      <main className="main-area">
        <header className="topbar">
          <button className="mobile-menu-button" onClick={() => setMobileMenu(true)} aria-label="Open menu"><Boxes size={20} /></button>
          <div className="breadcrumbs"><span>Workspace</span><span className="crumb-slash">/</span><b>{active}</b></div>
          <div className="topbar-actions"><div className="date-chip">{todayLabel}</div><div className="notification-wrap"><button className="icon-button notification-button" aria-label="Notifications" aria-expanded={notificationsOpen} onClick={() => setNotificationsOpen((open) => !open)}><Bell size={18} />{pendingRequests > 0 && <i />}</button>{notificationsOpen && <div className="notification-popover"><b>Notifications</b><p>{pendingRequests > 0 ? `${pendingRequests} request${pendingRequests === 1 ? '' : 's'} awaiting review.` : 'No new alerts right now.'}</p>{pendingRequests > 0 && <button className="text-button" onClick={() => { setNotificationsOpen(false); navigate('/requests') }}>Open requests <ArrowUpRight size={14} /></button>}</div>}</div><div className="topbar-divider" /><div className="topbar-user"><div className="avatar avatar-small">{user.full_name.slice(0, 1).toUpperCase()}</div><span>{user.full_name.split(' ')[0]}</span></div></div>
        </header>
        <div className="page-content">
          {active === 'Overview' && <DashboardPage greeting={greeting} />}
          {active === 'Assets' && <AssetsPage user={user} />}
          {active === 'Inventory' && <InventoryPage user={user} />}
          {active === 'Requests' && <RequestsPage user={user} />}
          {active === 'Activity log' && <ActivityPage />}
          {active === 'Departments' && <DepartmentsPage />}
          {active === 'Admin panel' && <AdminPage user={user} />}
        </div>
      </main>
    </div>
  )
}

function PageHeading({ eyebrow, title, description, action }: { eyebrow: string; title: string; description: string; action?: ReactNode }) {
  return <div className="page-heading"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{description}</p></div>{action}</div>
}

function DashboardPage({ greeting }: { greeting: string }) {
  const [data, setData] = useState<Dashboard | null>(null)
  const [error, setError] = useState('')
  useEffect(() => { api.get<Dashboard>('/dashboard').then(({ data: result }) => setData(result)).catch(() => setError('Dashboard data could not be loaded.')) }, [])
  function exportReport() {
    if (!data) return
    const rows = [
      ['Metric', 'Value'],
      ['Registered assets', data.total_assets],
      ['Available assets', data.available_assets],
      ['Assigned assets', data.assigned_assets],
      ['Stock items', data.inventory_items],
      ['Low stock items', data.low_stock_items],
      ['Pending requests', data.pending_requests],
    ]
    const csv = rows.map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(',')).join('\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `unitrack-report-${new Date().toISOString().slice(0, 10)}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

  const metrics = useMemo(() => data ? [
    { label: 'Registered assets', value: data.total_assets, icon: Tag, tone: 'violet', note: `${data.available_assets} available` },
    { label: 'Assigned assets', value: data.assigned_assets, icon: ArrowUpRight, tone: 'blue', note: 'Currently in use' },
    { label: 'Stock items', value: data.inventory_items, icon: Boxes, tone: 'green', note: `${data.low_stock_items} need attention` },
    { label: 'Pending requests', value: data.pending_requests, icon: ClipboardList, tone: 'amber', note: 'Awaiting review' },
  ] : [], [data])

  return <>
    <PageHeading eyebrow="DEPARTMENT SNAPSHOT" title={greeting} description="Here’s what’s happening across your inventory today." action={<button className="button button-subtle" onClick={exportReport} disabled={!data}><ArrowDownRight size={16} /> Export report</button>} />
    {error && <div className="error-banner">{error}</div>}
    <section className="metric-grid">
      {metrics.map(({ label, value, icon: Icon, tone, note }) => <article className="metric-card" key={label}><div className={`metric-icon ${tone}`}><Icon size={18} /></div><div className="metric-label">{label}</div><div className="metric-value">{data ? value.toLocaleString() : '—'}</div><div className="metric-note">{note}</div></article>)}
    </section>
    <Suspense fallback={<div className="chart-grid"><div className="panel trend-panel">Loading charts…</div></div>}>
      <DashboardCharts data={data} />
    </Suspense>
    <section className="panel activity-panel">
      <div className="panel-heading"><div><h3>Recent activity</h3><p>A running record of changes in your department</p></div><button className="text-button" onClick={() => window.dispatchEvent(new CustomEvent('navigate-section', { detail: 'Activity log' }))}>View activity <ArrowUpRight size={15} /></button></div>
      <ActivityRows rows={data?.recent_activity ?? []} />
    </section>
  </>
}

function AssetsPage({ user }: { user: User }) {
  const [assets, setAssets] = useState<Asset[]>([])
  const [search, setSearch] = useState('')
  const [modal, setModal] = useState(false)
  const [editing, setEditing] = useState<Asset | null>(null)
  const [error, setError] = useState('')
  const canEdit = ['super_admin', 'departmental_admin', 'inventory_officer'].includes(user.role)
  const refresh = () => api.get<Asset[]>('/assets').then(({ data }) => setAssets(data)).catch(() => setError('Assets could not be loaded.'))
  useEffect(() => { void refresh() }, [])
  const shown = assets.filter((asset) => `${asset.asset_tag} ${asset.name}`.toLowerCase().includes(search.toLowerCase()))

  return <>
    <PageHeading eyebrow="ASSET REGISTER" title="Assets" description="Track equipment, ownership and current condition." action={canEdit ? <button className="button button-primary" onClick={() => setModal(true)}><Plus size={17} /> Register asset</button> : undefined} />
    {error && <div className="error-banner">{error}</div>}
    <div className="toolbar"><div className="search-field"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by name or asset tag" /></div><span className="result-count">{shown.length} records</span></div>
    <div className="panel table-panel"><table><thead><tr><th>ASSET</th><th>CATEGORY</th><th>LOCATION</th><th>ASSIGNED TO</th><th>STATUS</th></tr></thead><tbody>
      {shown.map((asset) => <tr key={asset.id}><td><div className="entity-cell"><span className="table-icon"><Tag size={16} /></span><span><b>{asset.name}</b><small>{asset.asset_tag}</small></span></div></td><td>{asset.category_name}</td><td>{asset.location_name}</td><td>{asset.assigned_to_name ?? <span className="muted">—</span>}</td><td>{canEdit ? <button className="status-edit" onClick={() => setEditing(asset)}><StatusPill value={asset.status} /><ChevronDown size={12} /></button> : <StatusPill value={asset.status} />}</td></tr>)}
      {!shown.length && <tr><td colSpan={5}><EmptyState text="No assets match your search." /></td></tr>}
    </tbody></table></div>
    {modal && <AssetModal user={user} onClose={() => setModal(false)} onSaved={() => { setModal(false); void refresh() }} />}
    {editing && <AssetStatusModal asset={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void refresh() }} />}
  </>
}

function InventoryPage({ user }: { user: User }) {
  const [items, setItems] = useState<InventoryItem[]>([])
  const [modal, setModal] = useState(false)
  const [adjusting, setAdjusting] = useState<InventoryItem | null>(null)
  const [search, setSearch] = useState('')
  const [error, setError] = useState('')
  const canEdit = ['super_admin', 'departmental_admin', 'inventory_officer'].includes(user.role)
  const refresh = () => api.get<InventoryItem[]>('/inventory').then(({ data }) => setItems(data)).catch(() => setError('Inventory could not be loaded.'))
  useEffect(() => { void refresh() }, [])
  const shown = items.filter((item) => `${item.name} ${item.sku}`.toLowerCase().includes(search.toLowerCase()))

  return <>
    <PageHeading eyebrow="STOCK CONTROL" title="Inventory" description="Monitor consumables, quantities and replenishment thresholds." action={canEdit ? <button className="button button-primary" onClick={() => setModal(true)}><PackagePlus size={17} /> Add stock item</button> : undefined} />
    {error && <div className="error-banner">{error}</div>}
    <div className="toolbar"><div className="search-field"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search stock by name or item code" /></div><span className="result-count">{shown.length} records</span></div>
    <div className="inventory-summary"><span><Boxes size={17} /> <b>{items.length}</b> stock items</span><span className="low-stock-summary"><i /> {items.filter((item) => item.is_low_stock).length} below minimum stock</span></div>
    <div className="panel table-panel"><table><thead><tr><th>ITEM</th><th>CATEGORY</th><th>LOCATION</th><th>ON HAND</th><th>MINIMUM</th><th>STOCK LEVEL</th>{canEdit && <th />}</tr></thead><tbody>
      {shown.map((item) => <tr key={item.id}><td><div className="entity-cell"><span className="table-icon table-icon-blue"><Boxes size={16} /></span><span><b>{item.name}</b><small>{item.sku}</small></span></div></td><td>{item.category_name}</td><td>{item.location_name}</td><td><b>{item.quantity}</b> <span className="muted">{item.unit}</span></td><td>{item.minimum_quantity}</td><td><span className={`stock-label ${item.is_low_stock ? 'stock-low' : 'stock-ok'}`}><i />{item.is_low_stock ? 'Reorder soon' : 'In stock'}</span></td>{canEdit && <td><button className="button button-small button-subtle" onClick={() => setAdjusting(item)}>Adjust</button></td>}</tr>)}
      {!shown.length && <tr><td colSpan={canEdit ? 7 : 6}><EmptyState text={items.length ? 'No stock items match your search.' : 'No inventory has been recorded yet.'} /></td></tr>}
    </tbody></table></div>
    {modal && <InventoryModal user={user} onClose={() => setModal(false)} onSaved={() => { setModal(false); void refresh() }} />}
    {adjusting && <AdjustStockModal item={adjusting} onClose={() => setAdjusting(null)} onSaved={() => { setAdjusting(null); void refresh() }} />}
  </>
}

function RequestsPage({ user }: { user: User }) {
  const [requests, setRequests] = useState<RequestRecord[]>([])
  const [assets, setAssets] = useState<Asset[]>([])
  const [items, setItems] = useState<InventoryItem[]>([])
  const [modal, setModal] = useState(false)
  const [error, setError] = useState('')
  const canReview = ['super_admin', 'departmental_admin', 'inventory_officer'].includes(user.role)
  async function refresh() {
    try {
      const [requestResponse, assetResponse, inventoryResponse] = await Promise.all([api.get<RequestRecord[]>('/requests'), api.get<Asset[]>('/assets'), api.get<InventoryItem[]>('/inventory')])
      setRequests(requestResponse.data)
      setAssets(assetResponse.data)
      setItems(inventoryResponse.data)
    } catch {
      setError('Requests could not be loaded.')
    }
  }
  useEffect(() => {
    let active = true
    Promise.all([api.get<RequestRecord[]>('/requests'), api.get<Asset[]>('/assets'), api.get<InventoryItem[]>('/inventory')])
      .then(([requestResponse, assetResponse, inventoryResponse]) => {
        if (!active) return
        setRequests(requestResponse.data)
        setAssets(assetResponse.data)
        setItems(inventoryResponse.data)
      })
      .catch(() => {
        if (active) setError('Requests could not be loaded.')
      })
    return () => { active = false }
  }, [])
  async function review(request: RequestRecord, status: 'approved' | 'rejected') {
    try { await api.patch(`/requests/${request.id}`, { status }); await refresh() } catch { setError('This request could not be updated. Check that the item is still available.') }
  }
  return <>
    <PageHeading eyebrow="REQUESTS" title="Requests" description="Review allocations, stock requests and service needs." action={user.role !== 'auditor' ? <button className="button button-primary" onClick={() => setModal(true)}><Plus size={17} /> New request</button> : undefined} />
    {error && <div className="error-banner">{error}</div>}
    <div className="panel table-panel"><table><thead><tr><th>REQUEST</th><th>SUBMITTED BY</th><th>DATE</th><th>STATUS</th>{canReview && <th>ACTION</th>}</tr></thead><tbody>
      {requests.map((request) => <tr key={request.id}><td><div className="entity-cell"><span className="table-icon table-icon-amber"><ClipboardList size={16} /></span><span><b>{request.subject}</b><small>{request.kind} · {request.note || `Request #${request.id}`}</small></span></div></td><td>{request.requester_name}</td><td>{new Date(request.created_at).toLocaleDateString()}</td><td><StatusPill value={request.status} /></td>{canReview && <td>{request.status === 'pending' ? <div className="row-actions"><button title="Approve" className="action-button approve" onClick={() => void review(request, 'approved')}><Check size={16} /></button><button title="Reject" className="action-button reject" onClick={() => void review(request, 'rejected')}><X size={16} /></button></div> : <span className="muted">Reviewed</span>}</td>}</tr>)}
      {!requests.length && <tr><td colSpan={canReview ? 5 : 4}><EmptyState text="There are no requests to show." /></td></tr>}
    </tbody></table></div>
    {modal && <RequestModal assets={assets.filter((asset) => asset.status === 'available')} items={items} onClose={() => setModal(false)} onSaved={() => { setModal(false); void refresh() }} />}
  </>
}

function AdminPage({ user }: { user: User }) {
  const [departments, setDepartments] = useState<Department[]>([])
  const [users, setUsers] = useState<User[]>([])
  const [departmentName, setDepartmentName] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const refresh = async () => {
    const [departmentResponse, userResponse] = await Promise.all([
      api.get<Department[]>('/departments'),
      api.get<User[]>('/users'),
    ])
    setDepartments(departmentResponse.data)
    setUsers(userResponse.data)
  }

  useEffect(() => {
    if (user.email.toLowerCase() === ADMIN_EMAIL) void refresh().catch(() => setError('Admin data could not be loaded.'))
  }, [user.email])

  async function createDepartment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api.post('/departments', { name: departmentName })
      setDepartmentName('')
      await refresh()
    } catch {
      setError('Department could not be created.')
    } finally {
      setBusy(false)
    }
  }

  async function createUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    const form = new FormData(event.currentTarget)
    try {
      await api.post('/users', {
        full_name: String(form.get('full_name')),
        email: String(form.get('email')).trim().toLowerCase(),
        password: String(form.get('password')),
        role: String(form.get('role')),
        department_id: form.get('department_id') ? Number(form.get('department_id')) : null,
      })
      event.currentTarget.reset()
      await refresh()
    } catch (error: any) {
      setError(error?.response?.data?.detail ? String(error.response.data.detail) : 'User could not be created.')
    } finally {
      setBusy(false)
    }
  }

  if (user.email.toLowerCase() !== ADMIN_EMAIL) {
    return <EmptyState text="You do not have access to the Admin panel." />
  }

  return <>
    <PageHeading eyebrow="ADMINISTRATION" title="Admin panel" description="Manage departments and workspace accounts." />
    {error && <div className="error-banner">{error}</div>}
    <div className="admin-grid">
      <section className="panel admin-card">
        <div className="panel-heading"><div><h3>Departments</h3><p>Create departments and their workspaces</p></div></div>
        <form className="admin-inline-form" onSubmit={createDepartment}>
          <input value={departmentName} onChange={(event) => setDepartmentName(event.target.value)} placeholder="New department name" required minLength={2} />
          <button className="button button-primary" disabled={busy || departmentName.length < 2}><Plus size={16} /> Add</button>
        </form>
        <div className="admin-list">{departments.map((department) => <div className="admin-list-row" key={department.id}><Building2 size={15} /><b>{department.name}</b></div>)}</div>
      </section>
      <section className="panel admin-card">
        <div className="panel-heading"><div><h3>Create user</h3><p>Add an account with a workspace role</p></div></div>
        <form className="admin-user-form" onSubmit={createUser}>
          <Field label="Full name"><input name="full_name" required minLength={2} placeholder="Jane Doe" /></Field>
          <Field label="Email address"><input name="email" type="email" required placeholder="staff@university.edu" /></Field>
          <Field label="Password"><input name="password" type="password" required minLength={12} placeholder="At least 12 characters" /></Field>
          <div className="form-grid">
            <Field label="Role"><select name="role" defaultValue="staff_member"><option value="staff_member">Staff member</option><option value="departmental_admin">Department administrator</option><option value="inventory_officer">Inventory officer</option><option value="auditor">Read-only auditor</option></select></Field>
            <Field label="Department"><select name="department_id" defaultValue=""><option value="">Select department</option>{departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}</select></Field>
          </div>
          <button className="button button-primary" disabled={busy}>{busy ? 'Saving…' : 'Create user'}</button>
        </form>
      </section>
    </div>
    <section className="panel table-panel admin-users"><table><thead><tr><th>ACCOUNT</th><th>ROLE</th><th>DEPARTMENT</th><th>STATUS</th></tr></thead><tbody>{users.map((account) => <tr key={account.id}><td><div className="entity-cell"><span className="table-icon"><ShieldCheck size={15} /></span><span><b>{account.full_name}</b><small>{account.email}</small></span></div></td><td>{roleLabels[account.role] ?? account.role}</td><td>{account.department_name ?? 'University-wide'}</td><td><StatusPill value={account.is_active ? 'available' : 'missing'} /></td></tr>)}{!users.length && <tr><td colSpan={4}><EmptyState text="No accounts found." /></td></tr>}</tbody></table></section>
  </>
}

function DepartmentsPage() {
  const [rows, setRows] = useState<Department[]>([])
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const refresh = () => api.get<Department[]>('/departments').then(({ data }) => setRows(data)).catch(() => setError('Departments could not be loaded.'))
  useEffect(() => { void refresh() }, [])
  async function create(event: FormEvent) {
    event.preventDefault()
    setError('')
    try { await api.post('/departments', { name }); setName(''); await refresh() } catch { setError('Department could not be created.') }
  }
  return <>
    <PageHeading eyebrow="DEPARTMENTS" title="Departments" description="Manage university departments and their workspaces." />
    {error && <div className="error-banner">{error}</div>}
    <form className="toolbar" onSubmit={create}>
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder="New department name" required minLength={2} />
      <button className="button button-primary" type="submit"><Plus size={16} /> Add department</button>
    </form>
    <div className="panel table-panel"><table><thead><tr><th>DEPARTMENT</th></tr></thead><tbody>
      {rows.map((d) => <tr key={d.id}><td>{d.name}</td></tr>)}
      {!rows.length && <tr><td><EmptyState text="No departments yet." /></td></tr>}
    </tbody></table></div>
  </>
}
function ActivityPage() {
  const [rows, setRows] = useState<ActivityRecord[]>([])
  const [error, setError] = useState('')
  useEffect(() => { api.get<ActivityRecord[]>('/activity').then(({ data }) => setRows(data)).catch(() => setError('Activity could not be loaded.')) }, [])
  return <>
    <PageHeading eyebrow="AUDIT TRAIL" title="Activity log" description="A transparent history of inventory and account changes." />
    {error && <div className="error-banner">{error}</div>}
    <section className="panel activity-panel"><ActivityRows rows={rows} /></section>
  </>
}

function ActivityRows({ rows }: { rows: ActivityRecord[] }) {
  if (!rows.length) return <EmptyState text="No activity has been recorded yet." />
  return <div className="activity-list">{rows.map((row) => <div className="activity-row" key={row.id}><div className="activity-mark"><Activity size={15} /></div><div className="activity-copy"><b>{row.details || row.action.replaceAll('.', ' ')}</b><span>{row.actor_name} · {row.entity_type}</span></div><time>{new Date(row.created_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</time></div>)}</div>
}

function AssetModal({ user, onClose, onSaved }: { user: User; onClose: () => void; onSaved: () => void }) {
  const [categories, setCategories] = useState<Category[]>([])
  const [locations, setLocations] = useState<Location[]>([])
  const [departments, setDepartments] = useState<Department[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const { register, handleSubmit, setValue, formState: { errors } } = useForm<AssetForm, unknown, z.output<typeof assetSchema>>({ resolver: zodResolver(assetSchema), defaultValues: { condition: 'good', department_id: user.department_id ?? undefined } })
  useEffect(() => { Promise.all([api.get<Category[]>('/categories'), api.get<Location[]>('/locations'), api.get<Department[]>('/departments')]).then(([a, b, c]) => { setCategories(a.data); setLocations(b.data); setDepartments(c.data); if (user.department_id !== null) setValue('department_id', user.department_id) }).catch(() => setError('Form options could not be loaded.')) }, [setValue, user.department_id])
  const submit = handleSubmit(async (values) => {
    setBusy(true)
    setError('')
    try { await api.post('/assets', { ...values, purchase_cost: values.purchase_cost === '' ? null : values.purchase_cost }); onSaved() } catch { setError('Asset could not be saved. Check that the asset tag is unique.') } finally { setBusy(false) }
  })
  return <Modal title="Register an asset" onClose={onClose}><form className="modal-form" onSubmit={submit}>
    <div className="form-grid"><Field label="Asset name" error={errors.name?.message}><input {...register('name')} placeholder="e.g. MacBook Pro 14”" /></Field><Field label="Asset tag" error={errors.asset_tag?.message}><input {...register('asset_tag')} placeholder="e.g. IT-2026-014" /></Field>
      <Field label="Category" error={errors.category_id?.message}><select {...register('category_id')} defaultValue=""><option value="" disabled>Select category</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></Field>
      <Field label="Location" error={errors.location_id?.message}><select {...register('location_id')} defaultValue=""><option value="" disabled>Select location</option>{locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}</select></Field>
      {user.role === 'super_admin' && <Field label="Department" error={errors.department_id?.message}><select {...register('department_id')}><option value="" disabled>Select department</option>{departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}</select></Field>}
      <Field label="Condition"><select {...register('condition')}><option value="new">New</option><option value="good">Good</option><option value="fair">Fair</option><option value="poor">Poor</option><option value="damaged">Damaged</option></select></Field>
      <Field label="Purchase cost (optional)"><input type="number" min="0" step="0.01" {...register('purchase_cost')} placeholder="0.00" /></Field></div>
    {error && <div className="form-error">{error}</div>}<div className="modal-actions"><button type="button" className="button button-subtle" onClick={onClose}>Cancel</button><button className="button button-primary" disabled={busy}>{busy ? 'Saving…' : 'Save asset'}</button></div>
  </form></Modal>
}

function InventoryModal({ user, onClose, onSaved }: { user: User; onClose: () => void; onSaved: () => void }) {
  const [categories, setCategories] = useState<Category[]>([])
  const [locations, setLocations] = useState<Location[]>([])
  const [departments, setDepartments] = useState<Department[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const { register, handleSubmit, setValue, formState: { errors } } = useForm<InventoryForm, unknown, z.output<typeof inventorySchema>>({ resolver: zodResolver(inventorySchema), defaultValues: { unit: 'units', quantity: 0, minimum_quantity: 0, department_id: user.department_id ?? undefined } })
  useEffect(() => { Promise.all([api.get<Category[]>('/categories'), api.get<Location[]>('/locations'), api.get<Department[]>('/departments')]).then(([a, b, c]) => { setCategories(a.data); setLocations(b.data); setDepartments(c.data); if (user.department_id !== null) setValue('department_id', user.department_id) }).catch(() => setError('Form options could not be loaded.')) }, [setValue, user.department_id])
  const submit = handleSubmit(async (values) => {
    setBusy(true)
    setError('')
    try { await api.post('/inventory', values); onSaved() } catch { setError('Item could not be saved. Check that the item code is unique.') } finally { setBusy(false) }
  })
  return <Modal title="Add a stock item" onClose={onClose}><form className="modal-form" onSubmit={submit}>
    <div className="form-grid"><Field label="Item name" error={errors.name?.message}><input {...register('name')} placeholder="e.g. A4 copy paper" /></Field><Field label="Item code" error={errors.sku?.message}><input {...register('sku')} placeholder="e.g. ST-0082" /></Field>
      <Field label="Category"><select {...register('category_id')} defaultValue=""><option value="" disabled>Select category</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></Field>
      <Field label="Location"><select {...register('location_id')} defaultValue=""><option value="" disabled>Select location</option>{locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}</select></Field>
      {user.role === 'super_admin' && <Field label="Department" error={errors.department_id?.message}><select {...register('department_id')}><option value="" disabled>Select department</option>{departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}</select></Field>}
      <Field label="Quantity"><input type="number" min="0" {...register('quantity')} /></Field><Field label="Minimum stock"><input type="number" min="0" {...register('minimum_quantity')} /></Field>
      <Field label="Unit"><input {...register('unit')} placeholder="boxes, units…" /></Field></div>
    {error && <div className="form-error">{error}</div>}<div className="modal-actions"><button type="button" className="button button-subtle" onClick={onClose}>Cancel</button><button className="button button-primary" disabled={busy}>{busy ? 'Saving…' : 'Save item'}</button></div>
  </form></Modal>
}

function AssetStatusModal({ asset, onClose, onSaved }: { asset: Asset; onClose: () => void; onSaved: () => void }) {
  const [status, setStatus] = useState(asset.status)
  const [condition, setCondition] = useState(asset.condition)
  const [assignedTo, setAssignedTo] = useState(asset.assigned_to_id ? String(asset.assigned_to_id) : '')
  const [users, setUsers] = useState<User[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (status === 'assigned') {
      api.get<User[]>('/users').then(({ data }) => setUsers(data)).catch(() => setUsers([]))
    }
  }, [status])
  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api.patch(`/assets/${asset.id}`, {
        status,
        condition,
        assigned_to_id: status === 'assigned' && assignedTo ? Number(assignedTo) : null,
      })
      onSaved()
    } catch {
      setError('Asset status could not be updated.')
    } finally {
      setBusy(false)
    }
  }
  return <Modal title="Update asset" onClose={onClose}><form className="modal-form" onSubmit={submit}>
    <p className="muted modal-intro">{asset.asset_tag} · {asset.name}</p>
    <div className="form-grid">
      <Field label="Status"><select value={status} onChange={(event) => setStatus(event.target.value as Asset['status'])}><option value="available">Available</option><option value="assigned">Assigned</option><option value="maintenance">Maintenance</option><option value="damaged">Damaged</option><option value="missing">Missing</option><option value="disposed">Disposed</option></select></Field>
      <Field label="Condition"><select value={condition} onChange={(event) => setCondition(event.target.value)}><option value="new">New</option><option value="good">Good</option><option value="fair">Fair</option><option value="poor">Poor</option><option value="damaged">Damaged</option></select></Field>
    </div>
    {status === 'assigned' && <Field label="Assigned to"><select required value={assignedTo} onChange={(event) => setAssignedTo(event.target.value)}><option value="" disabled>Select a department user</option>{users.map((person) => <option key={person.id} value={person.id}>{person.full_name}</option>)}</select></Field>}
    {error && <div className="form-error">{error}</div>}
    <div className="modal-actions"><button type="button" className="button button-subtle" onClick={onClose}>Cancel</button><button className="button button-primary" disabled={busy}>{busy ? 'Saving…' : 'Update asset'}</button></div>
  </form></Modal>
}

function AdjustStockModal({ item, onClose, onSaved }: { item: InventoryItem; onClose: () => void; onSaved: () => void }) {
  const [quantity, setQuantity] = useState('')
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent) {
    event.preventDefault()
    setError('')
    setBusy(true)
    try { await api.post(`/inventory/${item.id}/adjust`, { quantity_change: Number(quantity), reason }); onSaved() } catch { setError('Adjustment failed. Check the quantity and reason.') } finally { setBusy(false) }
  }
  return <Modal title="Adjust stock" onClose={onClose}><form className="modal-form" onSubmit={submit}><p className="muted modal-intro">{item.name} · current balance <b>{item.quantity} {item.unit}</b></p><Field label="Change in quantity"><input type="number" required value={quantity} onChange={(event) => setQuantity(event.target.value)} placeholder="Use a minus sign for stock out" /></Field><Field label="Reason"><input required minLength={3} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="e.g. Received purchase order #204" /></Field>{error && <div className="form-error">{error}</div>}<div className="modal-actions"><button type="button" className="button button-subtle" onClick={onClose}>Cancel</button><button className="button button-primary" disabled={busy}>{busy ? 'Saving…' : 'Record adjustment'}</button></div></form></Modal>
}

function RequestModal({ assets, items, onClose, onSaved }: { assets: Asset[]; items: InventoryItem[]; onClose: () => void; onSaved: () => void }) {
  const [kind, setKind] = useState<'asset' | 'inventory' | 'maintenance' | 'return'>('asset')
  const [subject, setSubject] = useState('')
  const [quantity, setQuantity] = useState('1')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api.post('/requests', { kind, asset_id: kind === 'inventory' ? null : Number(subject), inventory_item_id: kind === 'inventory' ? Number(subject) : null, quantity: kind === 'inventory' ? Number(quantity) : 1, note })
      onSaved()
    } catch { setError('Request could not be submitted. Please check the item and try again.') } finally { setBusy(false) }
  }
  const options = kind === 'inventory' ? items : assets.filter((asset) => kind === 'asset' ? asset.status === 'available' : asset.status === 'assigned')
  return <Modal title="Create a request" onClose={onClose}><form className="modal-form" onSubmit={submit}>
    <Field label="Request type"><select value={kind} onChange={(event) => { setKind(event.target.value as typeof kind); setSubject('') }}><option value="asset">Request an asset</option><option value="inventory">Request inventory</option><option value="maintenance">Report maintenance</option><option value="return">Request a return</option></select></Field>
    <Field label={kind === 'inventory' ? 'Stock item' : 'Asset'}><select required value={subject} onChange={(event) => setSubject(event.target.value)}><option value="" disabled>Select an item</option>{options.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
    {kind === 'inventory' && <Field label="Quantity"><input type="number" min="1" required value={quantity} onChange={(event) => setQuantity(event.target.value)} /></Field>}
    <Field label="Note (optional)"><textarea value={note} onChange={(event) => setNote(event.target.value)} placeholder="Add context for the reviewer" rows={3} /></Field>
    {error && <div className="form-error">{error}</div>}<div className="modal-actions"><button type="button" className="button button-subtle" onClick={onClose}>Cancel</button><button className="button button-primary" disabled={busy || !options.length}>{busy ? 'Submitting…' : 'Submit request'}</button></div>
  </form></Modal>
}

function Field({ label, error, children }: { label: string; error?: string; children: ReactNode }) {
  return <label className="field">{label}{children}{error && <small className="field-error">{error}</small>}</label>
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    function onKey(event: KeyboardEvent) { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><div className="modal-heading"><h2 id="modal-title">{title}</h2><button className="icon-button" onClick={onClose} aria-label="Close dialog"><X size={19} /></button></div>{children}</section></div>
}

function StatusPill({ value }: { value: string }) {
  return <span className={`status-pill status-${value.replaceAll('_', '-')}`}><i />{value.replaceAll('_', ' ')}</span>
}

function EmptyState({ text }: { text: string }) {
  return <div className="empty-state"><span className="empty-icon"><Archive size={20} /></span><p>{text}</p></div>
}

export default App
