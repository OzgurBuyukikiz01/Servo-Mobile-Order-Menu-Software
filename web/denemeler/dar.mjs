// Dar ekran (telefon) ölçümü: taşma ve 44 px altında dokunma hedefi olmamalı.
import { expect } from '@playwright/test'

export const DAR = { width: 393, height: 851 }

const olc = (page) => page.evaluate(() => ({
  // onay kutusunun hedefi etiketidir
  kucuk: [...document.querySelectorAll('button, a, summary, select, label, input:not([type=checkbox], [type=radio])')]
    .filter((e) => e.checkVisibility())
    .map((e) => [e, e.getBoundingClientRect()])
    .filter(([, r]) => r.width && (r.height < 43.5 || r.width < 43.5))
    .map(([e, r]) => `${e.tagName} ${e.textContent.trim().slice(0, 30)} ${Math.round(r.width)}x${Math.round(r.height)}`),
  tasan: Math.max(0, document.documentElement.scrollWidth - innerWidth),
  pencere: Math.max(0, ...[...document.querySelectorAll('.pencere')].map((e) => e.scrollWidth - e.clientWidth)),
}))

export const darUygun = async (page, ne) => expect(await olc(page), ne).toEqual({ kucuk: [], tasan: 0, pencere: 0 })
