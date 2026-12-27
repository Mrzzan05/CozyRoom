import { useEffect } from 'react';
import {
  subscribeAndroidBackButton,
  subscribeAppActiveState,
} from './platform';
import { DioramaCanvas } from './renderer';
import { useGameStore } from './store/useGameStore';
import { GameHud } from './ui';

export function App() {
  const setAppActive = useGameStore((s) => s.setAppActive);
  const handleAndroidBack = useGameStore((s) => s.handleAndroidBack);
  const hydrateNativeState = useGameStore((s) => s.hydrateNativeState);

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

  return (
    <main className="relative h-dvh w-dvw overflow-hidden bg-stone-900">
      <DioramaCanvas />
      <GameHud />
    </main>
  );
}
