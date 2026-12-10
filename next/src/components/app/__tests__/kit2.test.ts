import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { useForm } from 'vee-validate'
import { toTypedSchema } from '@vee-validate/zod'
import KpiCard from '@/components/app/KpiCard.vue'
import ChartCard from '@/components/app/ChartCard.vue'
import FormField from '@/components/app/FormField.vue'
import ReadonlyField from '@/components/app/ReadonlyField.vue'
import ActionMenu from '@/components/app/ActionMenu.vue'
import { emailSchema } from '@/lib/validation'
import { z } from 'zod'

describe('KpiCard', () => {
  it('renders title, value, suffix, hint and progress', () => {
    const w = mount(KpiCard, {
      props: { title: 'Users', value: 12, suffix: '/ 50', hint: 'active', progress: 40 },
    })
    expect(w.text()).toContain('Users')
    expect(w.text()).toContain('12')
    expect(w.text()).toContain('/ 50')
    expect(w.text()).toContain('active')
    const bar = w.find('[data-test="kpi-progress"]')
    expect(bar.exists()).toBe(true)
    expect(bar.attributes('style')).toContain('width: 40%')
  })
  it('no progress bar without progress; clamps', () => {
    expect(mount(KpiCard, { props: { title: 't', value: 1 } }).find('[data-test="kpi-progress"]').exists()).toBe(false)
    const w = mount(KpiCard, { props: { title: 't', value: 1, progress: 250 } })
    expect(w.find('[data-test="kpi-progress"]').attributes('style')).toContain('width: 100%')
  })
})

describe('ChartCard', () => {
  it('renders title, subtitle and slot', () => {
    const w = mount(ChartCard, {
      props: { title: 'Sessions', subtitle: 'last 7' },
      slots: { default: '<div id="c">chart</div>' },
    })
    expect(w.text()).toContain('Sessions')
    expect(w.text()).toContain('last 7')
    expect(w.find('#c').exists()).toBe(true)
  })
})

describe('ReadonlyField', () => {
  it('shows label and value', () => {
    const w = mount(ReadonlyField, { props: { label: 'Email', value: 'a@b.com', dataTest: 'f' } })
    expect(w.text()).toContain('Email')
    expect(w.find('[data-test="f"]').text()).toContain('a@b.com')
  })
})

describe('FormField', () => {
  const Host = defineComponent({
    setup() {
      const { handleSubmit } = useForm({
        validationSchema: toTypedSchema(z.object({ email: emailSchema })),
        initialValues: { email: '' },
      })
      return { submit: handleSubmit(() => {}) }
    },
    render() {
      return h('form', { onSubmit: (e: Event) => { e.preventDefault(); (this as unknown as { submit: () => void }).submit() } }, [
        h(FormField, { name: 'email', label: 'Email', dataTest: 'f-email' }),
      ])
    },
  })
  it('renders input with data-test and shows validation message', async () => {
    const w = mount(Host, { attachTo: document.body })
    const input = w.find('input[data-test="f-email"]')
    expect(input.exists()).toBe(true)
    expect(w.text()).toContain('Email')
    await input.setValue('nope')
    await w.find('form').trigger('submit')
    await new Promise((r) => setTimeout(r, 20))
    expect(w.text()).toContain('Email must be valid')
    w.unmount()
  })
})

describe('ActionMenu', () => {
  it('renders trigger with data-test', () => {
    const w = mount(ActionMenu, {
      props: { items: [{ label: 'Delete', onSelect: vi.fn(), destructive: true, dataTest: 'm-del' }], dataTest: 'menu' },
    })
    expect(w.find('[data-test="menu"]').exists()).toBe(true)
  })
})
