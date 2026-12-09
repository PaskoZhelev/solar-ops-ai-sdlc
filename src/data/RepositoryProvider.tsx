import type { ReactNode } from 'react';
import type { SolarRepository } from './repository';
import { RepositoryContext } from './RepositoryContext';

interface RepositoryProviderProps {
  repository: SolarRepository;
  children: ReactNode;
}

export function RepositoryProvider({ repository, children }: RepositoryProviderProps) {
  return <RepositoryContext.Provider value={repository}>{children}</RepositoryContext.Provider>;
}
