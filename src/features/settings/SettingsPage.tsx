import { useState } from 'react';
import { useRepository } from '../../data/RepositoryContext';
import styles from './SettingsPage.module.css';

type ResetState = 'idle' | 'resetting' | 'done' | 'error';

export function SettingsPage() {
  const repository = useRepository();
  const [resetState, setResetState] = useState<ResetState>('idle');

  const handleReset = async () => {
    setResetState('resetting');
    try {
      await repository.resetToSeed();
      setResetState('done');
    } catch {
      setResetState('error');
    }
  };

  return (
    <>
      <h1>Settings</h1>
      <section className={styles.card} aria-labelledby="demo-data-heading">
        <h2 id="demo-data-heading">Demo data</h2>
        <p>Restore all sites, alerts and readings to the original demo data set.</p>
        <button
          type="button"
          className={styles.button}
          onClick={() => void handleReset()}
          disabled={resetState === 'resetting'}
        >
          Reset demo data
        </button>
        <p role="status" className={styles.status}>
          {resetState === 'done' && 'Demo data restored.'}
          {resetState === 'error' && 'Could not reset demo data.'}
        </p>
      </section>
    </>
  );
}
