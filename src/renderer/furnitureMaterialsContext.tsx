import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  type ReactNode,
} from 'react';
import {
  createFurniturePbrLibrary,
  type FurniturePbrLibrary,
} from './pbrMaterials';

const FurniturePbrContext = createContext<FurniturePbrLibrary | null>(null);

/**
 * Creates shared procedural PBR bump/roughness detail maps once per canvas mount
 * and disposes every GPU texture deterministically on unmount.
 */
export function FurniturePbrProvider({
  children,
}: {
  readonly children: ReactNode;
}) {
  const library = useMemo(() => createFurniturePbrLibrary(), []);

  useEffect(() => {
    return () => {
      library.dispose();
    };
  }, [library]);

  return (
    <FurniturePbrContext.Provider value={library}>
      {children}
    </FurniturePbrContext.Provider>
  );
}

export function useFurniturePbr(): FurniturePbrLibrary | null {
  return useContext(FurniturePbrContext);
}
