import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { login } from "@/lib/actions";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  if (await getSession()) redirect("/");
  const { error } = await searchParams;

  return (
    <div style={{ minHeight: "100vh", display: "grid", placeItems: "center" }}>
      <div className="card" style={{ width: 380 }}>
        <div className="brand" style={{ color: "var(--text)", paddingBottom: 12 }}>
          <span className="brand-mark">V</span>
          <span>VoyageCRM</span>
        </div>
        <p className="subtitle" style={{ marginBottom: 16 }}>
          Multi-tenant transport &amp; tourism CRM — UAE
        </p>
        {error && (
          <p style={{ color: "var(--red)", marginBottom: 12 }}>Invalid email or password.</p>
        )}
        <form action={login} style={{ display: "grid", gap: 12 }}>
          <label className="field">
            Email
            <input name="email" type="email" required placeholder="ops@falcon.ae" />
          </label>
          <label className="field">
            Password
            <input name="password" type="password" required placeholder="demo123" />
          </label>
          <button>Sign in</button>
        </form>
        <p className="subtitle" style={{ marginTop: 14, fontSize: 12 }}>
          Demo logins (password <code>demo123</code>): super@platform.ae, admin@falcon.ae,
          ops@falcon.ae, finance@falcon.ae, aman@falcon.ae (driver), maya@falcon.ae (guide)
        </p>
      </div>
    </div>
  );
}
