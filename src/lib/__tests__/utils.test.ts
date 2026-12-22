import { cn } from '../utils'

describe('cn', () => {
  it.each([
    '11',
    '11.5',
    '12',
    '12.5',
    '13',
  ])('keeps the custom text-%s size next to a color', (size) => {
    expect(cn(`text-${size}`, 'text-ink')).toBe(`text-${size} text-ink`)
    expect(cn('text-sm', `text-${size}`)).toBe(`text-${size}`)
  })

  it('merges custom radius and control height tokens', () => {
    expect(cn('rounded-card', 'rounded-lg')).toBe('rounded-lg')
    expect(cn('rounded-lg', 'rounded-tile')).toBe('rounded-tile')
    expect(cn('rounded-card', 'rounded-tile')).toBe('rounded-tile')
    expect(cn('h-control', 'h-8')).toBe('h-8')
    expect(cn('h-9', 'h-control')).toBe('h-control')
  })

  it('treats control as a spacing token for every spacing utility', () => {
    expect(cn('w-8', 'w-control')).toBe('w-control')
    expect(cn('size-control', 'size-6')).toBe('size-6')
    expect(cn('min-h-control', 'min-h-0')).toBe('min-h-0')
  })

  it.each([
    'segmented',
    'tool',
    'overlay',
    'menu',
    'modal',
    'selected-ring',
  ])('treats shadow-%s as a box shadow, not a shadow color', (name) => {
    expect(cn('shadow-sm', `shadow-${name}`)).toBe(`shadow-${name}`)
    expect(cn(`shadow-${name}`, 'shadow-none')).toBe('shadow-none')
    expect(cn(`shadow-${name}`, 'shadow-primary')).toBe(
      `shadow-${name} shadow-primary`,
    )
  })

  it('merges layout width and height tokens with other sizes', () => {
    expect(cn('w-sidebar', 'w-72')).toBe('w-72')
    expect(cn('w-sidebar', 'w-sidebar-right')).toBe('w-sidebar-right')
    expect(cn('h-8', 'h-header')).toBe('h-header')
    expect(cn('h-header', 'h-toolbar', 'h-footer')).toBe('h-footer')
    expect(cn('w-sidebar', 'h-header')).toBe('w-sidebar h-header')
  })
})
