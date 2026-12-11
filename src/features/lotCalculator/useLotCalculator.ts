import { useMemo } from 'react';
import type { LotCalculatorInput } from '../../../shared/lotCalculator';
import { calculateLotSize } from '../../domain/lotCalculator';

/** React adapter; the calculation remains reusable without React or Electron. */
export function useLotCalculator(input: LotCalculatorInput | null) {
  return useMemo(() => input ? calculateLotSize(input) : null, [input]);
}
