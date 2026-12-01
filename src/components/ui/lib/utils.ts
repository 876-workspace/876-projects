import { clsx, type ClassValue } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      'font-size': [
        'text-display',
        'text-title',
        'text-stat',
        'text-heading',
        'text-body',
        'text-caption',
        'text-small',
        'text-caption',
      ],
    },
  },
})

/**
 * Combines and merges Tailwind CSS classes.
 *
 * @param inputs - The classes to merge.
 * @returns The merged class string.
 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
