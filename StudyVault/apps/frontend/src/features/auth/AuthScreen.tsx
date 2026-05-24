export function AuthScreen(props: {
  title: string;
  subtitle: string;
  error?: string | null;
  loading?: boolean;
  onLogin?: () => void;
  onRegister?: () => void;
}) {
  const { title, subtitle, error, loading, onLogin, onRegister } = props;

  return (
    <main className="auth-shell">
      <section className="auth-stage">
        <div className="auth-brand-row">
          <div className="brand-mark" aria-hidden="true">
            <span className="brand-mark-blue" />
            <span className="brand-mark-green" />
            <span className="brand-mark-yellow" />
          </div>
          <div>
            <p className="eyebrow">StudyVault</p>
            <h1>{title}</h1>
          </div>
        </div>
        <p className="auth-copy">{subtitle}</p>
        {loading ? <p className="muted">Preparing authentication…</p> : null}
        {!loading && onLogin && onRegister ? (
          <div className="action-row">
            <button className="primary-button" onClick={onLogin}>
              Log In With Keycloak
            </button>
            <button className="secondary-button" onClick={onRegister}>
              Create Account
            </button>
          </div>
        ) : null}
        {error ? <p className="error-text">{error}</p> : null}
      </section>
    </main>
  );
}
