import styles from './ComingSoon.module.css';

interface ComingSoonProps {
  title: string;
  description?: string;
}

export function ComingSoon({ title, description }: ComingSoonProps) {
  return (
    <section className={styles.wrapper}>
      <h1>{title}</h1>
      <p className={styles.tag}>Coming soon</p>
      <p>{description ?? 'This feature is on the backlog and will be delivered by an AI agent.'}</p>
    </section>
  );
}
