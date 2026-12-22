/**
 * Instagram story üçün nəticə kartı (Instagram analizi 2, §2 "sosial valyuta"): 1080×1920 SVG, `toDataURL` ilə PNG olur.
 * Kartdakı hər rəqəm nəticədən gəlir (bal, faiz, seriya); ad və tələbə nömrəsi yazılmır.
 */
import { forwardRef } from 'react'
import Svg, { G, Rect, Text as SvgText } from 'react-native-svg'
import { t } from '../i18n/az'
import { brand, colors, type } from '../theme'
import { wrap } from '../lib/story'
import { LogoShapes } from './Brand'

export interface StoryData { heading: string; correct: number; total: number; percent: number; streak: number; exam: boolean }

export const StoryCard = forwardRef<Svg, { data: StoryData; width: number }>(function StoryCard({ data, width }, ref) {
  const lines = wrap(data.heading)
  return (
    <Svg ref={ref} width={width} height={(width * 16) / 9} viewBox="0 0 1080 1920" accessibilityLabel={t.story.a11y(data.correct, data.total)}>
      <Rect x="0" y="0" width="1080" height="1920" fill={colors.night} />
      <Rect x="0" y="0" width="1080" height="1180" fill={colors.band} />
      {/* Loqo ağ lövhədə (tətbiq ikonu kimi): qızılı zolaqda şüa və CC itərdi. */}
      <Rect x="380" y="50" width="320" height="288" rx="56" fill={brand.paper} />
      <G transform="translate(416.2 85.5) scale(0.34) translate(-151 -149)"><LogoShapes /></G>
      {lines.map((l, i) => (
        <SvgText key={i} x="540" y={420 + i * 78} textAnchor="middle" fill={colors.onBand} fontFamily={type.bold} fontSize="64">{l}</SvgText>
      ))}
      <SvgText x="540" y="900" textAnchor="middle" fill={colors.onBand} fontFamily={type.bold} fontSize="300" letterSpacing="-8">
        {`${data.correct}/${data.total}`}
      </SvgText>
      <Rect x="350" y="980" width="380" height="110" rx="55" fill={colors.onBand} />
      <SvgText x="540" y="1056" textAnchor="middle" fill={colors.band} fontFamily={type.bold} fontSize="60">{`${Math.round(data.percent)}%`}</SvgText>
      <SvgText x="540" y="1330" textAnchor="middle" fill={colors.ivory} fontFamily={type.bold} fontSize="58">
        {data.exam ? t.story.exam : t.story.practice}
      </SvgText>
      {data.streak > 0 ? (
        <SvgText x="540" y="1430" textAnchor="middle" fill={colors.goldBright} fontFamily={type.bold} fontSize="56">{t.story.streak(data.streak)}</SvgText>
      ) : null}
      <SvgText x="540" y="1700" textAnchor="middle" fill={colors.ivory} fontFamily={type.semibold} fontSize="46">{t.story.cta}</SvgText>
      <SvgText x="540" y="1770" textAnchor="middle" fill={colors.ivoryDim} fontFamily={type.semibold} fontSize="40">{t.story.sub}</SvgText>
    </Svg>
  )
})
