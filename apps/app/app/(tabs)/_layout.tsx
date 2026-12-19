/** Beş tablı əsas naviqasiya (ADR 0013): Əsas, Fənlər, Sınaq, Təkrar, Profil. Bülleten və Paket marşrutları qalır, Profildən açılır. */
import { Tabs } from 'expo-router/js-tabs'
import { TabBar } from '../../src/components/TabBar'
import { colors } from '../../src/theme'

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.night } }} tabBar={(p) => <TabBar {...p} />}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="subjects" />
      <Tabs.Screen name="exam" />
      <Tabs.Screen name="review" />
      <Tabs.Screen name="me" />
      <Tabs.Screen name="feed" />
      <Tabs.Screen name="pack" />
    </Tabs>
  )
}
