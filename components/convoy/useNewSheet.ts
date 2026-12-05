'use client'

import { useRouter } from 'next/navigation'
import { blankSheet } from '@/lib/convoy/calc'
import { isEmptySheet } from '@/lib/convoy/finish'
import { today } from '@/lib/convoy/format'
import { useBook } from './BookProvider'

/** Opens an untouched sheet if there is one, else creates an empty sheet dated today. The number comes when a vehicle is picked. */
export function useNewSheet() {
  const { book, mutate } = useBook()
  const router = useRouter()
  return () => {
    let s = book.sheets.find(isEmptySheet)
    if (!s) {
      s = blankSheet()
      s.from = today()
      const n = s
      mutate((b) => { b.sheets.push(n) })
    }
    router.push(`/dashboard/sheets/${s.id}`)
  }
}
