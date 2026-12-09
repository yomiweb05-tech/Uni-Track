export type User = {
  id: number
  full_name: string
  email: string
  role: 'super_admin' | 'departmental_admin' | 'inventory_officer' | 'staff_member' | 'auditor'
  department_id: number | null
  department_name: string | null
  is_active: boolean
}

export type Category = { id: number; name: string }
export type Department = { id: number; name: string }
export type Location = { id: number; name: string; building?: string }
export type AssetStatus = 'available' | 'assigned' | 'maintenance' | 'damaged' | 'disposed' | 'missing'

export type Asset = {
  id: number
  asset_tag: string
  name: string
  category_id: number
  category_name: string
  location_id: number
  location_name: string
  status: AssetStatus
  condition: string
  assigned_to_id: number | null
  assigned_to_name: string | null
  purchase_date: string | null
  purchase_cost: number | null
  serial_number: string | null
  notes: string
  created_at: string
}

export type InventoryItem = {
  id: number
  sku: string
  name: string
  category_id: number
  category_name: string
  location_id: number
  location_name: string
  quantity: number
  minimum_quantity: number
  unit: string
  unit_cost: number | null
  is_low_stock: boolean
}

export type RequestRecord = {
  id: number
  kind: string
  requester_id: number
  requester_name: string
  asset_id: number | null
  inventory_item_id: number | null
  subject: string
  quantity: number
  note: string
  status: 'pending' | 'approved' | 'rejected'
  created_at: string
}

export type ActivityRecord = {
  id: number
  actor_name: string
  action: string
  entity_type: string
  entity_id: number | null
  details: string
  created_at: string
}

export type Dashboard = {
  total_assets: number
  available_assets: number
  assigned_assets: number
  maintenance_assets: number
  damaged_assets: number
  disposed_assets: number
  inventory_items: number
  low_stock_items: number
  pending_requests: number
  asset_statuses: Record<string, number>
  inventory_by_category: Record<string, number>
  recent_activity: ActivityRecord[]
}
