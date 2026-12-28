import { useEffect } from 'react';
import {
  subscribeAndroidBackButton,
  subscribeAppActiveState,
  type TextScale,
} from './platform';
import { DioramaCanvas } from './renderer';
import { useGameStore } from './store/useGameStore';
import { GameHud } from './ui';
import { isRtlLocale } from './ui/i18n';

const TEXT_SCALE_ROOT_PERCENT: Readonly<Record<TextScale, string>> = {
  normal: '100%',
  large: '112%',
  xlarge: '124%',
};

export function App() {
  const setAppActive = useGameStore((s) => s.setAppActive);
  const handleAndroidBack = useGameStore((s) => s.handleAndroidBack);
  const hydrateNativeState = useGameStore((s) => s.hydrateNativeState);
  const locale = useGameStore((s) => s.locale);
  const textScale = useGameStore((s) => s.textScale);
  const reducedMotion = useGameStore((s) => s.reducedMotion);

  useEffect(() => {
    void hydrateNativeState();
    const activeSub = subscribeAppActiveState((active) => {
      setAppActive(active);
    });
    const backSub = subscribeAndroidBackButton(() => handleAndroidBack());

    return () => {
      activeSub.dispose();
      backSub.dispose();
    };
  }, [setAppActive, handleAndroidBack, hydrateNativeState]);

  // Synchronize document language, RTL direction, accessible text scaling, and reduced motion.
  useEffect(() => {
    if (typeof document === 'undefined') {
      return;
    }
    const root = document.documentElement;
    root.lang = locale;
    root.dir = isRtlLocale(locale) ? 'rtl' : 'ltr';
    root.style.fontSize = TEXT_SCALE_ROOT_PERCENT[textScale];
    root.classList.toggle('nb-reduced-motion', reducedMotion);
  }, [locale, textScale, reducedMotion]);

  return (
    <main
      dir={isRtlLocale(locale) ? 'rtl' : 'ltr'}
      className="relative h-dvh w-dvw overflow-hidden bg-[#241913]"
    >
      <DioramaCanvas />
      <GameHud />
    </main>
  );
}
