import { createContext, useContext } from 'react';

export type GarmentUnitContextValue = {
  multiUnit: boolean;
  units: string[];
  /** '' = All Units, '__common__' = Common / Shared, or exact unit name */
  activeUnit: string;
  setActiveUnit: (unit: string) => void;
};

export const GarmentUnitContext = createContext<GarmentUnitContextValue>({
  multiUnit: false,
  units: [],
  activeUnit: '',
  setActiveUnit: () => {},
});

export const useGarmentUnit = () => useContext(GarmentUnitContext);

export const matchesActiveUnit = (
  recordUnit: string | undefined,
  activeUnit: string,
  multiUnit: boolean,
) => {
  if (!multiUnit || !activeUnit) return true;
  if (activeUnit === '__common__') return !recordUnit;
  return recordUnit === activeUnit;
};

export const resolvedActiveUnit = (activeUnit: string, multiUnit: boolean) =>
  multiUnit && activeUnit && activeUnit !== '__common__' ? activeUnit : '';
