import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import type { ColumnDef } from '@tanstack/vue-table'
import DataTable from '@/components/app/DataTable.vue'
import { toServerQuery } from '@/lib/tableQuery'
import i18n from '@/i18n'

interface Row { email: string; lastName: string; group?: string }
const columns: ColumnDef<Row>[] = [
  { accessorKey: 'lastName', header: 'Last Name' },
  { accessorKey: 'email', header: 'Email' },
]
const rows: Row[] = [
  { email: 'c@x.com', lastName: 'Cohen', group: 'A' },
  { email: 'a@x.com', lastName: 'Adler', group: 'A' },
  { email: 'b@x.com', lastName: 'Barak', group: 'B' },
]
const base = { columns, data: rows, rowKey: (r: Row) => r.email, dataTest: 't' }
const mnt = (props: Record<string, unknown>, slots: Record<string, string> = {}) =>
  mount(DataTable, { props: { ...base, ...props } as never, slots, global: { plugins: [i18n] } })
const names = (w: ReturnType<typeof mnt>) => w.findAll('[data-test="t-row"]').map((r) => r.findAll('td')[0]!.text())

describe('toServerQuery', () => {
  it('maps state to the profiles body', () => {
    expect(toServerQuery({ pageIndex: 2, pageSize: 10, sorting: [{ id: 'lastName', desc: true }], globalFilter: 'ab' }))
      .toEqual({ offset: 20, limit: 10, sortBy: ['lastName'], sortDesc: [true], search: 'ab' })
  })
})

describe('DataTable', () => {
  it('client mode sorts on header click', async () => {
    const w = mnt({ mode: 'client' })
    expect(names(w)).toEqual(['Cohen', 'Adler', 'Barak'])
    await w.find('[data-test="t-sort-lastName"]').trigger('click')
    expect(names(w)).toEqual(['Adler', 'Barak', 'Cohen'])
    await w.find('[data-test="t-sort-lastName"]').trigger('click')
    expect(names(w)).toEqual(['Cohen', 'Barak', 'Adler'])
  })

  it('a number column sorts ascending on the first click, like a text column (old admin parity)', async () => {
    interface F { path: string; size: number }
    const files: F[] = [{ path: 'nubo1.log', size: 104857735 }, { path: 'error.log', size: 0 }, { path: 'nubo.log', size: 56801712 }]
    const w = mount(DataTable, {
      props: { columns: [{ accessorKey: 'path', header: 'File' }, { accessorKey: 'size', header: 'Size' }], data: files, rowKey: (r: F) => r.path, dataTest: 'f', mode: 'client' } as never,
      global: { plugins: [i18n] },
    })
    const first = () => w.findAll('[data-test="f-row"]').map((r) => r.findAll('td')[0]!.text())
    await w.find('[data-test="f-sort-size"]').trigger('click')
    expect(first()).toEqual(['error.log', 'nubo.log', 'nubo1.log'])
    await w.find('[data-test="f-sort-size"]').trigger('click')
    expect(first()).toEqual(['nubo1.log', 'nubo.log', 'error.log'])
  })

  it('client mode filters and pages', async () => {
    const w = mnt({ mode: 'client', state: { pageIndex: 0, pageSize: 10, sorting: [], globalFilter: 'bar' } })
    expect(names(w)).toEqual(['Barak'])
    const p = mnt({ mode: 'client', pageSizeOptions: [2, 10], state: { pageIndex: 0, pageSize: 2, sorting: [], globalFilter: '' } })
    expect(names(p)).toHaveLength(2)
    await p.find('[data-test="t-next"]').trigger('click')
    expect(names(p)).toEqual(['Barak'])
    expect(p.find('[data-test="t-pager"]').text()).toContain('3 of 3')
  })

  it('client mode steps back to the last page when rows shrink', async () => {
    const p = mnt({ mode: 'client', pageSizeOptions: [2, 10], state: { pageIndex: 0, pageSize: 2, sorting: [], globalFilter: '' } })
    await p.find('[data-test="t-next"]').trigger('click')
    expect(names(p)).toEqual(['Barak'])
    await p.setProps({ data: rows.slice(0, 2) } as never)
    expect(names(p)).toEqual(['Cohen', 'Adler'])
    expect(p.find('[data-test="t-pager"]').text()).toContain('1-2 of 2')
    const states = p.emitted('update:state') as [{ pageIndex: number }][]
    expect(states.at(-1)![0].pageIndex).toBe(0)
  })

  it('client mode keeps a restored page while data is still empty', async () => {
    const p = mnt({ mode: 'client', data: [], pageSizeOptions: [2, 10], state: { pageIndex: 1, pageSize: 2, sorting: [], globalFilter: '' } })
    await p.setProps({ data: rows } as never)
    expect(names(p)).toEqual(['Barak'])
  })

  it('server mode emits state and renders total', async () => {
    const w = mnt({ mode: 'server', total: 57, state: { pageIndex: 0, pageSize: 10, sorting: [], globalFilter: '' } })
    expect(w.find('[data-test="t-pager"]').text()).toContain('1-10 of 57')
    expect(names(w)).toEqual(['Cohen', 'Adler', 'Barak'])
    await w.find('[data-test="t-next"]').trigger('click')
    const ev = w.emitted('update:state')!
    expect(ev[ev.length - 1]![0]).toMatchObject({ pageIndex: 1, pageSize: 10 })
    await w.find('[data-test="t-sort-email"]').trigger('click')
    const last = w.emitted('update:state')!.at(-1)![0] as { sorting: unknown[] }
    expect(last.sorting).toEqual([{ id: 'email', desc: false }])
  })

  it('first/last page buttons only with firstLast; they jump to page 1 / the last page (GAP-B24)', async () => {
    expect(mnt({ mode: 'server', total: 57 }).find('[data-test="t-first"]').exists()).toBe(false)
    const w = mnt({ mode: 'server', total: 57, firstLast: true, state: { pageIndex: 0, pageSize: 10, sorting: [], globalFilter: '' } })
    expect(w.find('[data-test="t-first"]').attributes('disabled')).toBeDefined()
    expect(w.find('[data-test="t-first"]').attributes('aria-label')).toBe('First page')
    await w.find('[data-test="t-last"]').trigger('click')
    expect(w.emitted('update:state')!.at(-1)![0]).toMatchObject({ pageIndex: 5 })
    expect(w.find('[data-test="t-pager"]').text()).toContain('51-57 of 57')
    expect(w.find('[data-test="t-last"]').attributes('disabled')).toBeDefined()
    await w.find('[data-test="t-first"]').trigger('click')
    expect(w.emitted('update:state')!.at(-1)![0]).toMatchObject({ pageIndex: 0 })
  })

  it('selectable predicate disables rows, selectAll=false hides header checkbox', async () => {
    const w = mnt({ mode: 'client', selectable: (r: Row) => r.email !== 'a@x.com' })
    const boxes = w.findAll('[data-test="t-select"]')
    expect(boxes).toHaveLength(3)
    expect(boxes.map((b) => b.attributes('disabled') !== undefined)).toEqual([false, true, false])
    expect(w.find('[data-test="t-select-all"]').exists()).toBe(true)
    await boxes[0]!.trigger('click')
    expect(w.emitted('update:selected')!.at(-1)).toEqual([['c@x.com']])
    const n = mnt({ mode: 'client', selectable: true, selectAll: false })
    expect(n.find('[data-test="t-select-all"]').exists()).toBe(false)
  })

  it('emits row-click', async () => {
    const w = mnt({ mode: 'client' })
    await w.findAll('[data-test="t-row"]')[1]!.trigger('click')
    expect(w.emitted('row-click')![0]).toEqual([rows[1]])
  })

  it('renders expanded slot and cell slots', async () => {
    const w = mnt({ mode: 'client', expandable: true }, { expanded: '<i class="ex">more</i>', 'cell-email': '<b class="ce">x</b>' })
    expect(w.find('.ex').exists()).toBe(false)
    expect(w.findAll('.ce')).toHaveLength(3)
    await w.find('[data-test="t-expand"]').trigger('click')
    expect(w.find('.ex').exists()).toBe(true)
  })

  it('groupBy renders collapsible header rows', async () => {
    const w = mnt({ mode: 'client', groupBy: (r: Row) => r.group! })
    const heads = w.findAll('[data-test="t-group"]')
    expect(heads.map((h) => h.text())).toEqual(expect.arrayContaining(['A', 'B']))
    expect(w.findAll('[data-test="t-row"]')).toHaveLength(3)
    await heads[0]!.trigger('click')
    expect(w.findAll('[data-test="t-row"]')).toHaveLength(1)
  })

  it('shows empty text', () => {
    const w = mnt({ mode: 'client', data: [], emptyText: 'Nothing' })
    expect(w.text()).toContain('Nothing')
  })
})
