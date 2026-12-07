/**
 * Formalı ekranlarda klaviatura açıldıqda və ya məzmun böyüdükdə fokuslanmış sahəni
 * (altındakı əsas düymə ilə birlikdə) görünən zonaya sürüşdürən kontekst və hook.
 */
import { createContext, useCallback, useEffect, useRef, type ComponentRef, type RefObject } from 'react'
import { Keyboard, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollView, type TextInput } from 'react-native'
import { scrollDelta } from '../lib/keyboard'

export type InputRef = RefObject<ComponentRef<typeof TextInput> | null>

/** Fokuslanmış sahənin altında xəta qutusu (50–64 px), boşluqlar və əsas düymə (54–56 px) üçün saxlanılan məsafə. */
const KEYBOARD_BELOW = 160

/** Klaviatura rejimində olan `Screen` fokuslanan sahələri bu kontekstlə izləyir. */
export const KeyboardFocusContext = createContext<((input: InputRef) => void) | null>(null)

export function useKeyboardScroll(active: boolean) {
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null)
  const offsetY = useRef(0)
  const focusedRef = useRef<InputRef | null>(null)
  const keyboardTopRef = useRef<number | null>(null)
  const rafRef = useRef<number | null>(null)

  const cancelPending = useCallback(() => {
    if (rafRef.current != null) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
  }, [])

  const ensureVisible = useCallback(() => {
    const scrollNode = scrollRef.current
    const inputNode = focusedRef.current?.current
    if (!scrollNode || !inputNode || keyboardTopRef.current == null) return
    scrollNode.measureInWindow((_sx, sy, _sw, sh) => {
      if (sh <= 0) return
      inputNode.measureInWindow((_fx, fy, _fw, fh) => {
        const scroll = scrollRef.current
        const kbTop = keyboardTopRef.current
        if (!scroll || kbTop == null || focusedRef.current?.current !== inputNode || fh <= 0) return
        const scrollBottom = sy + sh
        const visibleBottom = kbTop > 0 ? Math.min(scrollBottom, kbTop) : scrollBottom
        const delta = scrollDelta(fy, fy + fh, sy, visibleBottom, KEYBOARD_BELOW)
        if (delta !== 0) {
          scroll.scrollTo({ y: Math.max(0, offsetY.current + delta), animated: true })
        }
      })
    })
  }, [])

  // İki kadr gözləyirik ki, `KeyboardAvoidingView` (xüsusən Android-də) yeni hündürlüyü tətbiq etsin.
  const scheduleEnsureVisible = useCallback(() => {
    cancelPending()
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null
        ensureVisible()
      })
    })
  }, [cancelPending, ensureVisible])

  const onInputFocus = useCallback((input: InputRef) => {
    focusedRef.current = input
    if (keyboardTopRef.current != null) {
      scheduleEnsureVisible()
    }
  }, [scheduleEnsureVisible])

  const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    offsetY.current = e.nativeEvent.contentOffset.y
  }, [])

  const onContentSizeChange = useCallback(() => {
    if (keyboardTopRef.current != null && focusedRef.current?.current) {
      scheduleEnsureVisible()
    }
  }, [scheduleEnsureVisible])

  useEffect(() => {
    if (!active) return
    const initialTop = Keyboard.metrics()?.screenY ?? null
    keyboardTopRef.current = initialTop
    if (initialTop != null && focusedRef.current?.current) {
      scheduleEnsureVisible()
    }
    const showSub = Keyboard.addListener('keyboardDidShow', (e) => {
      keyboardTopRef.current = e.endCoordinates.screenY
      scheduleEnsureVisible()
    })
    const hideSub = Keyboard.addListener('keyboardDidHide', () => {
      keyboardTopRef.current = null
      cancelPending()
    })
    return () => {
      keyboardTopRef.current = null
      cancelPending()
      showSub.remove()
      hideSub.remove()
    }
  }, [active, cancelPending, scheduleEnsureVisible])

  return { scrollRef, onInputFocus, onScroll, onContentSizeChange }
}
