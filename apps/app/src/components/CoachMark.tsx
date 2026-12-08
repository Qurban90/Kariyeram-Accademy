/**
 * Bələdçi turu (coach-mark) örtüyü: ekranı qaraldır, hədəf elementin ətrafında qızılı çərçivəli
 * yuvarlaq pəncərə açır və yanında addım göstəricili izah kartı göstərir.
 */
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react'
import {
  AccessibilityInfo,
  Animated,
  Modal,
  Platform,
  StyleSheet,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Svg, { Path, Rect as SvgRect } from 'react-native-svg'
import { t } from '../i18n/az'
import { measureTarget, type TourTarget } from '../lib/tour'
import { font, motion, radius, space, type Palette } from '../theme'
import {
  cardLeft,
  cardTop,
  cardWidth,
  holeFor,
  holePath,
  keepMeasured,
  type Rect,
} from '../tour/layout'
import { Button, H, P, Text, usePalette, useSheet } from './ui'

export interface TourStep {
  target: TourTarget
  title: string
  body: string
  shape: 'rect' | 'circle'
}

interface MeasuredStep {
  step: TourStep
  rect: Rect
}

export function CoachMark({ steps, onClose, onUnavailable }: {
  steps: TourStep[]
  onClose(): void
  onUnavailable(): void
}) {
  const colors = usePalette()
  const s = useSheet(makeStyles)
  const win = useWindowDimensions()
  const insets = useSafeAreaInsets()

  const [items, setItems] = useState<MeasuredStep[] | null>(null)
  const [index, setIndex] = useState(0)
  const [fresh, setFresh] = useState<string | null>(null)
  const [reduceMotion, setReduceMotion] = useState(false)
  const [measuredCard, setMeasuredCard] = useState<{ index: number; height: number } | null>(null)
  const [opacity] = useState(() => new Animated.Value(0))

  const cardRef = useRef<ComponentRef<typeof View>>(null)
  const initialStepsRef = useRef(steps)
  const initialWinRef = useRef({ width: win.width, height: win.height })
  const itemsRef = useRef<MeasuredStep[] | null>(items)
  const onCloseRef = useRef(onClose)
  const onUnavailableRef = useRef(onUnavailable)
  const closedRef = useRef(false)
  const webFocusedRef = useRef(false)
  const announcedIndexRef = useRef<number | null>(null)

  useEffect(() => {
    onCloseRef.current = onClose
    onUnavailableRef.current = onUnavailable
  }, [onClose, onUnavailable])

  useEffect(() => {
    itemsRef.current = items
  }, [items])

  const handleClose = useCallback(() => {
    if (closedRef.current) return
    closedRef.current = true
    onCloseRef.current()
  }, [])

  // Qoşulanda bütün addımları ölçürük və azaldılmış hərəkət ayarını oxuyuruq.
  useEffect(() => {
    let active = true
    const list = initialStepsRef.current
    const size = initialWinRef.current
    void Promise.all([
      Promise.all(list.map((step) => measureTarget(step.target, size))),
      AccessibilityInfo.isReduceMotionEnabled().catch(() => false),
    ]).then(([rects, reduced]) => {
      if (!active) return
      setReduceMotion(Boolean(reduced))
      const kept = keepMeasured(list, rects)
      if (kept.length === 0) {
        onUnavailableRef.current()
        return
      }
      setItems(kept)
      setIndex(0)
      setFresh(`0:${size.width}x${size.height}`)
    })
    return () => { active = false }
  }, [])

  const hasItems = items !== null
  const current = items ? items[index] : undefined
  const total = items ? items.length : 0
  const stepKey = `${index}:${win.width}x${win.height}`
  const isFresh = fresh === stepKey
  const cardH = measuredCard !== null && measuredCard.index === index ? measuredCard.height : null
  const cardVisible = hasItems && isFresh && cardH !== null

  // Addım dəyişəndə kartın hündürlüyü əvvəlki addımla eyni olarsa `onLayout` yenidən işə düşməyə bilər;
  // növbəti kadrda ölçünü birbaşa oxuyub kartın gizli qalmasının qarşısını alırıq.
  useEffect(() => {
    if (!hasItems || cardH !== null) return
    let active = true
    const raf = requestAnimationFrame(() => {
      cardRef.current?.measureInWindow((_x, _y, _w, h) => {
        if (!active || h <= 0) return
        setMeasuredCard((prev) => (prev && prev.index === index ? prev : { index, height: h }))
      })
    })
    return () => {
      active = false
      cancelAnimationFrame(raf)
    }
  }, [hasItems, cardH, index])

  // Kartın hündürlüyü bilinən kimi görünmə animasiyası (azaldılmış hərəkətdə dərhal görünür).
  useEffect(() => {
    if (!cardVisible) {
      opacity.setValue(0)
      return
    }
    if (reduceMotion) {
      opacity.setValue(1)
      return
    }
    opacity.setValue(0)
    const anim = Animated.timing(opacity, {
      toValue: 1,
      duration: motion.base,
      useNativeDriver: Platform.OS !== 'web',
    })
    anim.start()
    return () => { anim.stop() }
  }, [cardVisible, index, reduceMotion, opacity])

  // Yalnız yerli platformalarda ekran oxuyucusuna elan edilir; vebdə canlı sahə (`accessibilityLiveRegion`) istifadə olunur ki, ikiqat oxunmasın.
  const currentTitle = current?.step.title
  const currentBody = current?.step.body
  const stepNumber = index + 1
  useEffect(() => {
    if (Platform.OS === 'web' || !isFresh || !currentTitle || !currentBody || total === 0) return
    if (announcedIndexRef.current === index) return
    announcedIndexRef.current = index
    AccessibilityInfo.announceForAccessibility(
      t.tour.announce(stepNumber, total, currentTitle, currentBody),
    )
  }, [isFresh, index, stepNumber, total, currentTitle, currentBody])

  // Addım və ya pəncərə ölçüsü dəyişdikdə cari hədəfi iki kadr sonra yenidən ölçürük.
  useEffect(() => {
    if (!hasItems || isFresh) return

    let active = true
    let raf1: number | null = null
    let raf2: number | null = null
    const size = { width: win.width, height: win.height }

    raf1 = requestAnimationFrame(() => {
      raf1 = null
      raf2 = requestAnimationFrame(() => {
        raf2 = null
        if (!active) return
        const cur = itemsRef.current?.[index]
        if (!cur) return
        void measureTarget(cur.step.target, size).then((rect) => {
          if (!active) return
          if (rect && rect.width > 0 && rect.height > 0) {
            setItems((prevItems) => {
              if (!prevItems) return prevItems
              const existing = prevItems[index]
              if (!existing || existing.step.target !== cur.step.target) return prevItems
              const updated = prevItems.slice()
              updated[index] = { step: existing.step, rect }
              return updated
            })
            setFresh(stepKey)
          } else if (index + 1 < (itemsRef.current?.length ?? 0)) {
            opacity.stopAnimation()
            opacity.setValue(0)
            setIndex(index + 1)
          } else {
            handleClose()
          }
        })
      })
    })

    return () => {
      active = false
      if (raf1 !== null) cancelAnimationFrame(raf1)
      if (raf2 !== null) cancelAnimationFrame(raf2)
    }
  }, [hasItems, isFresh, index, win.width, win.height, stepKey, handleClose, opacity])

  // Yalnız veb: Escape turu bağlayır.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        handleClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [handleClose])

  // Yalnız veb: kart ilk dəfə görünəndə fokus "Növbəti" düyməsinə keçir.
  useEffect(() => {
    if (Platform.OS !== 'web' || !cardVisible || webFocusedRef.current) return
    webFocusedRef.current = true
    if (typeof document !== 'undefined') {
      (document.querySelector('[data-testid="tour-next"]') as HTMLElement | null)?.focus()
    }
  }, [cardVisible])

  if (!items || !current) return null

  const size = { width: win.width, height: win.height }
  const hole = isFresh ? holeFor(current.rect, current.step.shape, size, radius.md) : null
  const overlayPath = hole
    ? holePath(size, hole)
    : `M0 0H${Math.max(0, size.width)}V${Math.max(0, size.height)}H0Z`
  const width = cardWidth(size)
  const left = hole ? cardLeft(hole, width, size) : 0
  const top = hole ? cardTop(hole, cardH ?? 0, size, insets).top : 0
  const last = index === total - 1

  const next = () => {
    if (index >= total - 1) {
      handleClose()
      return
    }
    opacity.stopAnimation()
    opacity.setValue(0)
    setIndex(index + 1)
  }

  const handleCardLayout = (e: LayoutChangeEvent) => {
    const h = e.nativeEvent.layout.height
    if (h <= 0) return
    setMeasuredCard((prev) => (
      prev && prev.index === index && Math.abs(prev.height - h) < 0.5
        ? prev
        : { index, height: h }
    ))
  }

  return (
    <Modal
      visible
      transparent
      statusBarTranslucent
      animationType={reduceMotion ? 'none' : 'fade'}
      onRequestClose={handleClose}
    >
      <View style={s.root}>
        <View
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          aria-hidden
        >
          <Svg width={size.width} height={size.height}>
            <Path d={overlayPath} fill={colors.overlay} fillRule="evenodd" />
            {hole ? (
              <SvgRect
                x={hole.x}
                y={hole.y}
                width={hole.width}
                height={hole.height}
                rx={hole.radius}
                ry={hole.radius}
                fill="none"
                stroke={colors.gold}
                strokeWidth={2}
              />
            ) : null}
          </Svg>
        </View>

        <View
          pointerEvents={cardVisible ? 'auto' : 'none'}
          style={[s.cardPos, { width, left, top }, !cardVisible && s.hidden]}
        >
          <Animated.View
            ref={cardRef}
            onLayout={handleCardLayout}
            accessibilityViewIsModal
            role="dialog"
            aria-modal
            aria-label={t.tour.dialogLabel}
            accessibilityLiveRegion={Platform.OS === 'web' ? 'polite' : 'none'}
            style={[s.card, { opacity }]}
          >
            <Text testID="tour-step" accessibilityLabel={t.tour.stepA11y(stepNumber, total)} style={s.step}>
              {t.tour.step(stepNumber, total)}
            </Text>
            <H level={3}>{current.step.title}</H>
            <P small>{current.step.body}</P>
            <View style={s.actions}>
              <Button
                testID="tour-next"
                label={last ? t.common.start : t.common.next}
                style={s.nextBtn}
                onPress={last ? handleClose : next}
              />
              {last ? null : (
                <Button
                  variant="quiet"
                  testID="tour-skip"
                  label={t.common.skip}
                  style={s.skipBtn}
                  onPress={handleClose}
                />
              )}
            </View>
          </Animated.View>
        </View>
      </View>
    </Modal>
  )
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  root: { flex: 1 },
  cardPos: { position: 'absolute' },
  hidden: { opacity: 0 },
  card: {
    backgroundColor: colors.surfaceTop,
    borderColor: colors.lineStrong,
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: space.lg,
    gap: space.md,
  },
  step: { fontSize: font.small, color: colors.ivoryDim },
  actions: { flexDirection: 'row-reverse', gap: space.sm },
  nextBtn: { flex: 1, minHeight: 54 },
  skipBtn: { minHeight: 54 },
})
