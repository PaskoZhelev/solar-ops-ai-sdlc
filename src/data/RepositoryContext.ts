import { createContext, useContext } from 'react';
import type { SolarRepository } from './repository';

export const RepositoryContext = createContext<SolarRepository | null>(null);

export function useRepository(): SolarRepository {
  const repository = useContext(RepositoryContext);
  if (!repository) {
    throw new Error('useRepository must be used inside <RepositoryProvider>');
  }
  return repository;
}
