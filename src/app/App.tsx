import { HashRouter } from 'react-router';
import type { SolarRepository } from '../data/repository';
import { RepositoryProvider } from '../data/RepositoryProvider';
import { AppRoutes } from './routes';

interface AppProps {
  repository: SolarRepository;
}

export function App({ repository }: AppProps) {
  return (
    <RepositoryProvider repository={repository}>
      <HashRouter>
        <AppRoutes />
      </HashRouter>
    </RepositoryProvider>
  );
}
