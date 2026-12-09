export function LoadingMessage({ label = 'Loading…' }: { label?: string }) {
  return <p role="status">{label}</p>;
}

export function ErrorMessage({ error }: { error: Error }) {
  return <p role="alert">Something went wrong: {error.message}</p>;
}
