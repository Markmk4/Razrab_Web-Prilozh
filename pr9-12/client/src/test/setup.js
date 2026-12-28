import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

afterEach(() => {
  cleanup();
  localStorage.clear();
  // clearAllMocks очищает счётчики вызовов, но сохраняет реализации в vi.hoisted()
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});